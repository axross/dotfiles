// each row of the clean-up table, carried out: what is closed, removed and kept.
import assert from 'node:assert/strict';
import test from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { answering, CHOSEN, commit, ghCalls, launch, pulls, readRecord, release, why } from './fixtures/release.mjs';

const whats = list => list.map(entry => entry.what).join('\n');

// a launch on GitHub whose pull request is merged at the branch's tip.
async function merged(t, options = {}) {
  const made = await launch(t, { outcome: 'merged', ...options });
  if (options.commits !== false) commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  return made;
}

test('row 7: a merged pull request at the tip of a clean worktree removes all that the launch made, without a question', { skip }, async t => {
  const { world, folder, brief, head, hasBranch, paneOpen, connectParent, records } = await merged(t);
  world.git(world.repo, 'update-ref', 'refs/remotes/origin/fix/retries', head());
  const parent = connectParent();
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual(parent.questions, []);
  assert.equal(paneOpen(), false);
  assert.equal(hasBranch(), false);
  // never a remote branch.
  assert.equal(world.git(world.repo, 'for-each-ref', '--format=%(refname)', 'refs/remotes/origin/fix'), 'refs/remotes/origin/fix/retries');
  assert.deepEqual(world.git(world.repo, 'worktree', 'list', '--porcelain').split('\n').filter(line => line.includes(folder) || line.includes(brief)), []);
  assert.deepEqual(records(), []);
  assert.match(whats(answer.closed), /pane Trace retries/);
  assert.match(whats(answer.removed), /worktree .*fix-retries\n.*branch fix\/retries/);
  assert.deepEqual(answer.kept, []);
  assert.deepEqual(answer.report, { outcome: 'merged', summary: 'Traced it.' });
  // the repository is named to gh, which runs outside it.
  const [{ args, cwd }] = ghCalls(world);
  assert.equal(args[args.indexOf('--repo') + 1], 'github.com/acme/widgets');
  assert.equal(args[args.indexOf('--head') + 1], 'fix/retries');
  assert.equal(cwd, world.home);
});

test('row 1: an open change on the branch closes the pane and keeps the worktree and the branch', { skip }, async t => {
  const { hasBranch, hasFolder, paneOpen, connectParent, records } = await merged(t);
  const answer = await release(connectParent(), { builds_on: true });
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.deepEqual([paneOpen(), hasFolder(), hasBranch()], [false, true, true]);
  assert.match(answer.kept[0].reason, /builds on the branch/);
  assert.equal(records().length, 1);
});

test('row 2: a failed report asks even where nothing would be lost, and says that an open pull request stays', { skip }, async t => {
  const made = await launch(t, { outcome: 'failed' });
  pulls(made.world, { state: 'OPEN', head: made.head() });
  const parent = made.connectParent({ answer: answering('remove everything named') });
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.match(parent.questions[0].message, /the report is failed, and the pull request is open and\s+stays open/);
  assert.equal(made.hasBranch(), false);
});

test('row 4: a contradiction keeps the pane, the worktree and the branch, and asks', { skip }, async t => {
  const made = await launch(t, { outcome: 'merged' });
  const parent = made.connectParent({ answer: answering('keep') });
  const answer = await release(parent);
  assert.deepEqual(why(answer), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /the report is merged, and the branch has no pull request/);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch(), made.closed()], [true, true, true, false]);
});

test('row 4: only the human\'s choice of removal closes and removes', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  pulls(made.world, { state: 'OPEN', head: made.head() });
  const answer = await release(made.connectParent({ answer: answering('remove the worktree, keep the branch') }));
  assert.deepEqual(why(answer), ['kept', 'the human chose to keep it']);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [false, false, true]);
});

test('row 5: a closed report on a merged pull request asks', { skip }, async t => {
  const made = await merged(t, { outcome: 'closed' });
  const parent = made.connectParent({ answer: answering('keep') });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /the report is closed, and the pull request was merged/);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [true, true, true]);
});

test('row 6: without a pull request a clean worktree goes and the branch stays', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  commit(made.world, made.folder, 'feature.txt');
  const parent = made.connectParent();
  const answer = await release(parent);
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.deepEqual(parent.questions, []);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [false, false, true]);
  assert.match(answer.kept[0].reason, /no pull request: the branch stays/);
  assert.equal(readRecord(made.world).place.made.folder, false);
});

test('row 8: a commit that the merged pull request lacks is named, and stays unless the human chooses', { skip }, async t => {
  const made = await merged(t);
  commit(made.world, made.folder, 'later.txt');
  const parent = made.connectParent({ answer: answering('keep') });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /1 unmerged commit\n[\s\S]*commit: [0-9a-f]+ add later\.txt/);
  assert.equal(made.hasBranch(), true);
});

test('row 8: a pull request closed without merging asks', { skip }, async t => {
  const made = await launch(t, { outcome: 'closed' });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'CLOSED', head: made.head() });
  const parent = made.connectParent({ answer: answering('remove everything named') });
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.match(parent.questions[0].message, /closed without merging/);
  assert.equal(made.hasBranch(), false);
});
