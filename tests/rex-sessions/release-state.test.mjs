// where the pull request's state comes from, and what a caller's own choice changes.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { KEEP, REMOVE_WORKTREE } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { ALL, answering, aroundGit, assertNothingGone, BY_CALLER, CHOSEN, commit, launch, merged, pulls, pullsFor, release, UNKNOWN_PULL, why } from './fixtures/release.mjs';

const outsideGitHub = ({ world }) => world.git(world.repo, 'remote', 'set-url', 'origin', world.origin);

for (const [name, arrange, cause] of [
  ['a remote that is not on GitHub', outsideGitHub, /origin is not on GitHub/],
  ['gh that fails', made => made.world.update(state => { state.behaviour.gh = 'fail'; }), /gh could not list/],
  ['several pull requests of the branch', ({ world, branch, base }) =>
    pullsFor(world, branch)({ state: 'MERGED', head: base }, { state: 'OPEN', head: base }), /several pull requests/],
]) {
  test(`row 3: ${name} puts the state to the human, and no answer keeps everything`, { skip }, async t => {
    const made = await launch(t, { outcome: 'merged' });
    arrange(made);
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['needs_human', UNKNOWN_PULL]);
    assert.match(parent.questions[0].message.replace(/\s+/g, ' '), cause);
    assert.equal(parent.questions[0].requestedSchema.properties.choice.default, 'unknown');
    assertNothingGone(made);
  });
}

test('row 3: the state and head that the human gives go through the rows that follow', { skip }, async t => {
  const made = await launch(t, { outcome: 'merged' });
  outsideGitHub(made);
  commit(made.world, made.folder, 'feature.txt');
  const parent = made.connectParent({ answer: () => ({ action: 'accept', content: { choice: 'merged', head: made.head() } }) });
  const answer = await release(parent);
  assert.equal(parent.questions.length, 1);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.equal(made.hasBranch(), false);
});

test('row 3: what is typed as the head is used only as a commit id', { skip }, async t => {
  const made = await launch(t, { outcome: 'merged' });
  outsideGitHub(made);
  for (const head of ['main', 'HEAD', '--output=/tmp/x', 'fix/retries']) {
    const answer = await release(made.connectParent({ answer: () => ({ action: 'accept', content: { choice: 'merged', head } }) }));
    assert.equal(answer.status, 'needs_human', head);
    assert.match(answer.reason, /not a commit id/);
  }
  assertNothingGone(made);
});

test('a pull request of a fork\'s branch of the same name is not taken for this one', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head(), owner: 'somebody-else' });
  const parent = made.connectParent();
  const answer = await release(parent);
  assert.deepEqual(why(answer), ['needs_human', UNKNOWN_PULL]);
  assert.match(parent.questions[0].message.replace(/\s+/g, ' '), /unrelated fork/);
  assertNothingGone(made);
});

test('the caller\'s choice keeps more without a question, and removes more only with one', { skip }, async t => {
  const fewer = await merged(t);
  const quiet = fewer.connectParent();
  const kept = await release(quiet, { resources: 'keep_branch' });
  assert.equal(kept.status, 'kept', JSON.stringify(kept));
  assert.deepEqual([quiet.questions.length, fewer.hasFolder(), fewer.hasBranch()], [0, false, true]);
  assert.deepEqual(kept.kept.map(entry => entry.reason), [BY_CALLER]);

  // without a pull request the table keeps the branch, so that removing it takes the human's yes.
  const more = await launch(t, { outcome: 'done' });
  const parent = more.connectParent({ answer: answering(KEEP, ALL) });
  assert.deepEqual(why(await release(parent, { resources: 'remove_all' })), ['kept', CHOSEN]);
  assert.deepEqual([parent.questions.length, more.hasFolder(), more.hasBranch()], [1, true, true]);
  assert.equal((await release(parent, { resources: 'remove_all' })).status, 'released');
  assert.deepEqual([parent.questions.length, more.hasFolder(), more.hasBranch()], [2, false, false]);
});

test('what stays is reported with why it stays', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  writeFileSync(join(made.folder, 'work.txt'), 'x');
  const answer = await release(made.connectParent({ answer: answering(REMOVE_WORKTREE) }), { resources: 'remove_worktree' });
  assert.deepEqual(answer.kept.map(entry => entry.reason), [BY_CALLER], JSON.stringify(answer));

  const failing = await merged(t);
  await aroundGit(failing.world, 'worktree remove', { before: 'echo "fatal: no" >&2; exit 1' });
  const failed = await release(failing.connectParent());
  assert.equal(failed.kept[2].what, `the brief ${failing.brief}`);
  assert.deepEqual(failed.kept.map(entry => entry.reason), ['git worktree failed: fatal: no', 'the removal stopped before it was reached', 'the removal stopped before it was reached'], JSON.stringify(failed));
});

test('more pull requests of the branch\'s name than one listing holds cannot be told apart', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const list = Array.from({ length: 120 }, () => ({ state: 'CLOSED', head: made.base, owner: 'somebody-else' }));
  pullsFor(made.world, made.branch)(...list);
  const parent = made.connectParent();
  const answer = await release(parent);
  assert.deepEqual(why(answer), ['needs_human', UNKNOWN_PULL]);
  assert.match(parent.questions[0].message.replace(/\s+/g, ' '), /too many pull requests/);
  assertNothingGone(made);
});

test('a removal beyond the table leads to the question, also where nothing would be lost', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const parent = made.connectParent({ answer: answering(KEEP) });
  const answer = await release(parent, { resources: 'remove_all' });
  assert.deepEqual(why(answer), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /you asked for more to be removed/);
  assertNothingGone(made);
});

test('keeping everything by the caller closes the pane, and a release that kept the worktree can be repeated', { skip }, async t => {
  const made = await merged(t);
  const kept = await release(made.connectParent(), { resources: 'keep_all' });
  assert.deepEqual(why(kept), ['kept', BY_CALLER]);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [false, true, true]);
  const again = await release(made.connectParent());
  assert.equal(again.status, 'released', JSON.stringify(again));
  assert.deepEqual([made.hasFolder(), made.hasBranch()], [false, false]);
});

test('a branch that the launch did not create stays', { skip }, async t => {
  const made = await merged(t, { existing: true });
  const answer = await release(made.connectParent());
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual([made.hasFolder(), made.hasBranch()], [false, true]);
});
