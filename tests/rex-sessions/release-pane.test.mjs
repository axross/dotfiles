// only the pane that still holds what the launch put there is closed, and a conversation that may still be at
// work keeps its worktree.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { choose, skip } from './fixtures/harness.mjs';
import { ALL, answering, assertNothingGone, BY_CALLER, CHOSEN, everything, launch, NO_PULL_REQUEST, release, sessionFile, why, writeRecord } from './fixtures/release.mjs';

const OTHER = '44444444-4444-4444-8444-444444444444';
const reportedDone = (t, options) => launch(t, { outcome: 'done', ...options });
function publishStatus({ world, childSession, folder }, status) {
  const session = { sessionId: childSession.conversation, cwd: folder, status };
  writeFileSync(sessionFile(world, childSession.hostPid), JSON.stringify(session));
}
const paneIs = (made, change) => made.world.update(state => change(state.blocks.find(block => block.block_id === made.childSession.blockId), state));

for (const [name, arrange] of [
  ['another conversation', made => made.world.become(made.childSession, OTHER)],
  ['another program', made => paneIs(made, (block, state) => {
    block.child = { pid: 9000, name: 'zsh' };
    state.processes.push({ pid: 9000, ppid: 1, name: 'zsh' });
  })],
]) {
  test(`a pane that now runs ${name} is not closed, and keeps its worktree`, { skip }, async t => {
    // a launch that no session accepted is proven by the process that it started.
    const made = await reportedDone(t, { accepted: name !== 'another program' });
    arrange(made);
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.reason, /does not provably run what the launch started/);
    assert.deepEqual(parent.questions, []);
    assertNothingGone(made);
  });
}

test('a pane that was moved is closed for the recorded conversation, keeps its worktree, and a repeat removes it', { skip }, async t => {
  const made = await reportedDone(t);
  made.world.move(made.childSession.blockId);
  const first = await release(made.connectParent());
  assert.equal(first.status, 'kept', JSON.stringify(first));
  assert.equal(first.kept[0].reason, 'its pane had been moved from where it was opened, so the worktree stays; release again to check what can be removed');
  assert.deepEqual(everything(made), [false, true, true]);
  const again = await release(made.connectParent());
  assert.deepEqual(everything(made), [false, false, true], JSON.stringify(again));
});

test('a child whose conversation is open elsewhere keeps its worktree', { skip }, async t => {
  for (const host of ['claude', 'codex']) {
    await t.test(host, async tt => {
      const made = await reportedDone(tt, { host });
      made.world.addSession({ host, conversation: made.childSession.conversation });
      const answer = await release(made.connectParent());
      assert.equal(answer.status, 'kept', JSON.stringify(answer));
      assert.match(answer.kept[0].reason, /open elsewhere/);
      assert.deepEqual(everything(made), [false, true, true]);
    });
  }
});

test('a pane that does not close keeps everything, and so does a program that outlives its pane', { skip }, async t => {
  for (const [close, reason, isOpen] of [['ignore', /could not be proven closed/, true], ['linger', /has not ended yet/, false]]) {
    await t.test(close, async tt => {
      const made = await reportedDone(tt);
      made.world.update(state => { state.behaviour.close = close; });
      const answer = await release(made.connectParent());
      assert.equal(answer.status, 'kept', JSON.stringify(answer));
      assert.match(answer.kept.at(-1).reason, reason);
      assert.deepEqual(everything(made), [isOpen, true, true]);
    });
  }
});

test('a child in the middle of a turn, or waiting for its human, is left as it is', { skip }, async t => {
  const made = await reportedDone(t);
  for (const status of ['busy', 'waiting', 'something new']) {
    publishStatus(made, status);
    assert.match((await release(made.connectParent())).reason, /in the middle of a turn or waits/, status);
  }
  assertNothingGone(made);
});

const inBackground = made => publishStatus(made, 'shell');
const COMMAND = /a background command runs in the session, and closing its pane ends it/;

test('a command that runs in the child\'s background is named, and the pane goes only by the human\'s choice', { skip }, async t => {
  const made = await reportedDone(t);
  inBackground(made);
  const parent = made.connectParent({ answer: answering('keep', ALL) });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, COMMAND);
  assert.equal(made.paneOpen(), true);
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual(everything(made), [false, false, false]);
});

test('where the worktree and the branch are kept, the background command is still asked about', { skip }, async t => {
  const made = await reportedDone(t);
  inBackground(made);
  const parent = made.connectParent({ answer: answering('no', 'yes') });
  assert.equal((await release(parent, { resources: 'keep_all' })).status, 'needs_human');
  assert.match(parent.questions[0].message, COMMAND);
  assert.equal(made.paneOpen(), true);
  assert.deepEqual(why(await release(parent, { resources: 'keep_all' })), ['kept', BY_CALLER]);
  assert.deepEqual(everything(made), [false, true, true]);
});

test('a background command that is found after an answer is asked about before the pane goes', { skip }, async t => {
  const made = await reportedDone(t);
  writeFileSync(join(made.folder, 'notes.txt'), 'x');
  const parent = made.connectParent({ answer: answering(() => { inBackground(made); return choose(ALL); }, ALL) });
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.equal(parent.questions.length, 2);
  assert.doesNotMatch(parent.questions[0].message, COMMAND);
  assert.match(parent.questions[1].message, COMMAND);
});

test('a Codex child is proven by the title of its pane, and left while its screen shows a turn', { skip }, async t => {
  const made = await reportedDone(t, { host: 'codex' });
  paneIs(made, block => { block.screen = '• Working (12s • esc to interrupt)\n> '; });
  assert.match((await release(made.connectParent())).reason, /in the middle of a turn/);
  paneIs(made, block => { block.screen = '> '; block.title.title = `work | ${OTHER}`; });
  const foreign = await release(made.connectParent());
  assert.deepEqual(why(foreign), ['kept', 'its pane does not provably run what the launch started there']);
  assert.equal(made.closed(), false);
  paneIs(made, block => { block.title.title = `work | ${made.childSession.conversation}`; });
  await release(made.connectParent());
  assert.deepEqual(everything(made), [false, false, true]);
});

// what Codex draws below a line, such as the prompt and a status line that wraps.
const below = rows => Array.from({ length: rows }, (_, row) => `  row ${row + 1}`).join('\n');

test('the drawn form of a running turn or an open question is read, not words of the transcript', { skip }, async t => {
  const made = await reportedDone(t, { host: 'codex' });
  const busy = [
    `• Working (14s • esc to interrupt)\n${below(12)}`,
    `◦ Reading the retry loop (1m 04s • esc to interrupt) · 1 background terminal running\n${below(8)}`,
    '  Allow the tool?\n  enter to submit | esc to cancel',
    '  Field 1/1\n  f6 to decline',
    '  Would you like to run it?\n  Press enter to confirm or esc to cancel',
  ];
  for (const screen of busy) {
    paneIs(made, block => { block.screen = screen; });
    assert.match((await release(made.connectParent())).reason, /in the middle of a turn/, screen);
  }
  assertNothingGone(made);
  paneIs(made, block => {
    block.screen = `• The hint says esc to interrupt, and a form says enter to submit.\n• Press esc to cancel there.\n${below(5)}`;
  });
  assert.deepEqual(why(await release(made.connectParent())), ['kept', NO_PULL_REQUEST]);
  assert.equal(made.paneOpen(), false);
});

test('a session of the launch\'s own that its last pane leaves empty is ended, and one that holds another pane stays', { skip }, async t => {
  for (const isShared of [false, true]) {
    await t.test(isShared ? 'shared' : 'empty', async tt => {
      const made = await reportedDone(tt);
      made.world.update(state => {
        state.sessions.push({ session_id: 'session-9', label: 'Own' });
        const block = state.blocks.find(entry => entry.block_id === made.childSession.blockId);
        Object.assign(block, { session_id: 'session-9', window_id: 'window-1' });
        if (isShared) state.blocks.push({ block_id: 'block:ffffffff-ffff-4fff-8fff-ffffffffffff', session_id: 'session-9', window_id: 'window-1', label: '', child: { pid: 1 }, foreground: { name: 'zsh' } });
      });
      writeRecord(made.world, record => { Object.assign(record.pane, { session: 'session-9', session_name: 'Own', created_session: 'session-9' }); });
      const answer = await release(made.connectParent());
      assert.equal(answer.status, 'kept', JSON.stringify(answer));
      const names = list => list.map(entry => entry.what);
      assert.ok(names(answer.closed).some(name => name.includes('pane Trace retries')));
      assert.equal(names(answer.closed).includes('the Rex session Trace retries'), !isShared);
      assert.equal(names(answer.kept).includes('the Rex session Trace retries'), isShared);
      assert.equal(made.world.read().sessions.some(session => session.session_id === 'session-9'), isShared);
      assert.equal(made.paneOpen(), false);
    });
  }
});

test('a repository that another worktree lies inside of keeps the folder', { skip }, async t => {
  const made = await reportedDone(t);
  made.world.git(made.world.repo, 'worktree', 'add', '--quiet', '-b', 'inner', join(made.folder, 'inner'));
  const answer = await release(made.connectParent({ answer: answering(ALL) }));
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.match(answer.kept[0].reason, /another worktree lies inside/);
  assert.equal(made.hasFolder(), true);
});
