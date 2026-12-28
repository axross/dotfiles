// what would be lost: named in one question, and removed only when the human chooses it.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { ROWS, rowsOf } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { skip } from './fixtures/harness.mjs';
import { accept, answering, CHOSEN, commit, launch, release, UNANSWERED, why } from './fixtures/release.mjs';

const ALL = 'remove everything named';
const everything = made => [made.paneOpen(), made.hasFolder(), made.hasBranch()];

test('uncommitted files, tracked or not, stay under every answer but a choice to delete', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  writeFileSync(join(made.folder, 'README.md'), 'changed\n');
  writeFileSync(join(made.folder, 'notes.txt'), 'new\n');
  const answers = [
    ['keep', () => accept('keep'), 'kept', CHOSEN],
    ['declined', () => ({ action: 'decline' }), 'needs_human', UNANSWERED],
    ['dismissed', () => ({ action: 'cancel' }), 'needs_human', UNANSWERED],
    ['empty', () => ({ action: 'accept', content: {} }), 'needs_human', UNANSWERED],
    ['unexpected', () => accept('yes'), 'needs_human', UNANSWERED],
    ['expired', () => null, 'needs_human', UNANSWERED],
  ];
  for (const [name, reply, status, reason] of answers) {
    const parent = made.connectParent({ answer: reply, questionTimeoutMs: 100 });
    const result = await release(parent);
    assert.deepEqual(why(result), [status, reason], name);
    assert.deepEqual(everything(made), [true, true, true], name);
  }
  const unable = await release(made.connectParent({ capabilities: {} }));
  assert.deepEqual(why(unable), ['needs_human', UNANSWERED]);
  assert.equal(made.closed(), false);

  const parent = made.connectParent({ answer: answering(ALL) });
  const result = await release(parent);
  assert.equal(result.status, 'released', JSON.stringify(result));
  const [{ message, requestedSchema }] = parent.questions;
  assert.match(message, /- 2 uncommitted or untracked files\nfile: README\.md\nfile: notes\.txt/);
  assert.deepEqual(requestedSchema.properties.choice.enum, ['keep', ALL, 'remove the worktree, keep the branch']);
  assert.equal(requestedSchema.properties.choice.default, 'keep');
  assert.deepEqual(everything(made), [false, false, false]);
});

test('ignored files go with a clean worktree, and the result names them', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  writeFileSync(join(made.world.repo, '.git', 'info', 'exclude'), '.env\n');
  writeFileSync(join(made.folder, '.env'), 'SECRET=1\n');
  const parent = made.connectParent();
  const result = await release(parent);
  assert.deepEqual(parent.questions, []);
  assert.match(result.removed[0].reason, /ignored files went with it: \.env/);
  assert.equal(made.hasFolder(), false);
});

test('a stash, an operation in progress, a lock and a hidden change are each named, and then removed by choice', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const { world, folder } = made;
  writeFileSync(join(folder, 'README.md'), 'stashed\n');
  world.git(folder, 'stash', 'push', '--quiet', '-m', 'half done');
  writeFileSync(join(world.git(folder, 'rev-parse', '--absolute-git-dir'), 'MERGE_HEAD'), `${made.base}\n`);
  world.git(folder, 'update-index', '--assume-unchanged', 'README.md');
  writeFileSync(join(folder, 'README.md'), 'unseen\n');
  world.git(world.repo, 'worktree', 'lock', '--reason', 'in use', folder);
  const parent = made.connectParent({ answer: answering(ALL) });
  const result = await release(parent);
  const { message } = parent.questions[0];
  assert.match(message, /1 stash entry \(it stays in the repository\)/);
  assert.match(message, /- a merge in progress/);
  assert.match(message, /- the worktree is locked: in use/);
  assert.match(message, /file: README\.md/);
  assert.equal(result.status, 'released', JSON.stringify(result));
  assert.equal(made.hasFolder(), false);
  assert.match(world.git(world.repo, 'stash', 'list'), /half done/);
});

test('commits of a detached HEAD are named before the worktree goes', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  made.world.git(made.folder, 'checkout', '--quiet', '--detach');
  commit(made.world, made.folder, 'loose.txt');
  const parent = made.connectParent({ answer: answering('keep') });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /1 commit of a detached HEAD\n[\s\S]*add loose\.txt/);
  assert.equal(made.hasFolder(), true);
});

test('a submodule that was checked out is named, as its repository goes with the worktree', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const { world, folder } = made;
  world.git(folder, '-c', 'protocol.file.allow=always', 'submodule', 'add', '--quiet', world.origin, 'library');
  world.git(folder, 'commit', '--quiet', '-m', 'add a submodule');
  const parent = made.connectParent({ answer: answering('keep', ALL) });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /1 submodule\n[\s\S]*submodule: library/);
  writeFileSync(join(folder, 'library', 'README.md'), 'changed inside\n');
  const result = await release(parent);
  assert.equal(result.status, 'released', JSON.stringify(result));
  assert.equal(made.hasFolder(), false);
});

test('files and commits added while the question is open are not lost: the human is asked anew', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const { world, folder } = made;
  writeFileSync(join(folder, 'first.txt'), '1\n');
  const parent = made.connectParent({ answer: answering(
    () => { writeFileSync(join(folder, 'second.txt'), '2\n'); return accept(ALL); },
    () => { commit(world, folder, 'third.txt'); return accept(ALL); },
    'keep',
  ) });
  const result = await release(parent);
  assert.deepEqual(why(result), ['kept', CHOSEN]);
  assert.equal(parent.questions.length, 3);
  assert.match(parent.questions[1].message, /file: second\.txt/);
  assert.match(parent.questions[2].message, /1 unmerged commit/);
  assert.deepEqual(everything(made), [true, true, true]);
});

test('a file that changes again and again is asked about three times, and then everything stays', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  writeFileSync(join(made.folder, 'log.txt'), '1\n');
  const grow = () => { writeFileSync(join(made.folder, 'log.txt'), 'x'.repeat(10), { flag: 'a' }); return accept(ALL); };
  const parent = made.connectParent({ answer: answering(grow, grow, grow, grow) });
  const result = await release(parent);
  assert.deepEqual(why(result), ['needs_human', 'there was more to lose after each answer, so everything is kept']);
  assert.equal(parent.questions.length, 3);
  assert.deepEqual(everything(made), [true, true, true]);
});

test('a long loss is counted first, named as far as the question shows it, and the rest is counted', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  for (let index = 0; index < 60; index++) writeFileSync(join(made.folder, `file-${String(index).padStart(2, '0')}-${'n'.repeat(index % 7 * 20)}.txt`), 'x');
  writeFileSync(join(made.folder, '(end of the question)'), 'x');
  const parent = made.connectParent({ answer: answering('keep') });
  await release(parent);
  const { message } = parent.questions[0];
  assert.ok(rowsOf(message) <= ROWS, `${rowsOf(message)} rows`);
  assert.match(message, /- 61 uncommitted or untracked files\nfile: /);
  const named = message.split('\n').filter(line => line.startsWith('file: ')).length;
  assert.match(message, new RegExp(`\\(${61 - named} more not shown\\)`));
  assert.equal(message.split('end of the question').length, 2, 'only the question\'s own end line');
});
