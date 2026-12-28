// how what was chosen is removed: only what the launch made, and only where it still is.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { ALL, answering, aroundGit, BY_CALLER, CHOSEN, commit, launch, pulls, release, why, writeRecord } from './fixtures/release.mjs';

test('any file in a private directory needs the question, and a link in it is removed, not followed', { skip }, async t => {
  const made = await launch(t, { type: 'directory', outcome: 'done' });
  const outside = join(made.world.root, 'outside.txt');
  writeFileSync(outside, 'mine\n');
  mkdirSync(join(made.folder, 'sub'));
  symlinkSync(made.world.root, join(made.folder, 'sub', 'link'));
  const parent = made.connectParent({ answer: answering('keep', ALL) });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /- 1 file in the directory\nfile: sub\/link/);
  assert.deepEqual(parent.questions[0].requestedSchema.properties.choice.enum, ['keep', ALL]);
  const result = await release(parent);
  assert.equal(result.status, 'released', JSON.stringify(result));
  assert.equal(existsSync(made.folder), false);
  assert.equal(readFileSync(outside, 'utf8'), 'mine\n');
});

test('an empty private directory goes without a question', { skip }, async t => {
  const made = await launch(t, { type: 'directory', outcome: 'done' });
  const parent = made.connectParent();
  assert.equal((await release(parent)).status, 'released');
  assert.deepEqual(parent.questions, []);
  assert.equal(existsSync(made.brief), false);
});

test('a directory or a worktree that was swapped for a link is left, and so is where the link leads', { skip }, async t => {
  for (const type of ['directory', 'worktree']) {
    await t.test(type, async tt => {
      const made = await launch(tt, { type, outcome: 'done' });
      const moved = `${made.folder}-moved`;
      const target = join(made.world.root, 'target');
      mkdirSync(target);
      writeFileSync(join(target, 'keep.txt'), 'mine\n');
      renameSync(made.folder, moved);
      symlinkSync(target, made.folder);
      const result = await release(made.connectParent({ answer: answering(ALL) }));
      assert.deepEqual(why(result), ['kept', `the ${type === 'directory' ? 'directory' : 'worktree folder'} no longer leads where it did`], JSON.stringify(result));
      assert.equal(readFileSync(join(target, 'keep.txt'), 'utf8'), 'mine\n');
      assert.ok(existsSync(moved));
    });
  }
});

test('a branch that another checkout holds is not deleted', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  made.world.git(made.world.repo, 'worktree', 'remove', made.folder);
  made.world.git(made.world.repo, 'checkout', '--quiet', 'fix/retries');
  const result = await release(made.connectParent(), { resources: 'keep_branch' });
  assert.deepEqual(why(result), ['kept', BY_CALLER]);
  const again = await release(made.connectParent({ answer: answering(ALL) }), { resources: 'remove_all' });
  assert.equal(made.hasBranch(), true);
  assert.match(again.kept[0].reason, /checked out|moved/);
});

test('no hook or configured program of the repository runs while it is released', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const marker = join(made.world.root, 'ran');
  for (const hook of ['reference-transaction', 'post-checkout']) {
    const file = join(made.world.repo, '.git', 'hooks', hook);
    writeFileSync(file, `#!/bin/sh\n: > '${marker}'\n`);
    await chmod(file, 0o755);
  }
  made.world.git(made.world.repo, 'config', 'core.fsmonitor', `: > '${marker}'`);
  made.world.git(made.world.repo, 'config', 'filter.probe.clean', `: > '${marker}'; cat`);
  made.world.git(made.world.repo, 'config', 'extensions.worktreeConfig', 'true');
  made.world.git(made.folder, 'config', '--worktree', 'filter.own.clean', `: > '${marker}'; cat`);
  writeFileSync(join(made.world.repo, '.git', 'info', 'attributes'), '* filter=probe\nREADME.md filter=own\n');
  // git has to read a file whose date changed through the filter to say whether it changed. the date changes after
  // the release's own reading, which refreshes what git holds of it.
  await aroundGit(made.world, 'worktree remove', { before: `touch -t 200001010000 '${join(made.folder, 'README.md')}'` });
  const result = await release(made.connectParent({ answer: answering(ALL) }), { resources: 'remove_all' });
  assert.equal(result.status, 'released', JSON.stringify(result));
  assert.equal(existsSync(marker), false);
});

test('the parent folder that the launch made goes only when it is empty', { skip }, async t => {
  for (const other of [false, true]) {
    await t.test(other ? 'not empty' : 'empty', async tt => {
      const made = await launch(tt, { outcome: 'done' });
      const root = join(made.world.root, 'codex-root');
      const folder = join(root, 'repo');
      mkdirSync(root);
      made.world.git(made.world.repo, 'worktree', 'move', made.folder, folder);
      if (other) writeFileSync(join(root, 'other.txt'), 'x');
      const { writeRecord } = await import('./fixtures/release.mjs');
      writeRecord(made.world, record => {
        Object.assign(record.place, { path: folder, real: folder, root, brief: `${folder}.brief.md`, made: { ...record.place.made, root: true } });
      });
      writeFileSync(`${folder}.brief.md`, `Worktree: ${folder}\nLaunch: launch-0000000000000001\n`);
      const result = await release(made.connectParent());
      assert.equal(existsSync(folder), false, JSON.stringify(result));
      assert.equal(existsSync(root), other);
    });
  }
});

// Windows removes what is in the folder that a session is in, and then fails on the folder itself.
const emptied = (answer, made) => {
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.deepEqual(answer.kept.map(entry => entry.what), [`the empty folder ${made.folder}`]);
  assert.deepEqual(readdirSync(made.folder), []);
  assert.deepEqual([existsSync(made.brief), made.records()], [false, []]);
  assert.match(answer.tell, /another working directory/);
};

test('a session that cannot delete its own worktree folder removes the rest and names the folder', { skip }, async t => {
  const made = await launch(t, { kind: 'independent', outcome: 'merged' });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  await aroundGit(made.world, 'worktree remove', { after: `mkdir '${made.folder}'; rc=255` });
  const answer = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
  emptied(answer, made);
  assert.equal(made.hasBranch(), false);
  assert.doesNotMatch(made.world.git(made.world.repo, 'worktree', 'list'), /fix-retries/);
});

test('a session that cannot delete its own directory removes what is in it and names it', { skip }, async t => {
  const made = await launch(t, { kind: 'independent', type: 'directory' });
  const work = dirname(made.folder);
  writeFileSync(join(made.folder, 'notes.txt'), 'x');
  const brief = join(made.world.root, 'brief.md');
  renameSync(made.brief, brief);
  made.brief = brief;
  writeRecord(made.world, record => { record.place.brief = brief; });
  await chmod(work, 0o500);
  // writable again before the world is cleared away.
  try { emptied(await release(made.connectChild({ answer: answering(ALL) }), { target: 'self', outcome: 'done' }), made); }
  finally { await chmod(work, 0o700); }
});
