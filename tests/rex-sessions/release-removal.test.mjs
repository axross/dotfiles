// how what was chosen is removed: only what the launch made, and only where it still is.
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, renameSync, rmdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { briefText } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { KEEP, REMOVE_WORKTREE } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { quoted, skip } from './fixtures/harness.mjs';
import { ALL, answering, aroundGit, BY_CALLER, CHOSEN, commit, LAUNCH, launch, pulls, release, why, writeRecord } from './fixtures/release.mjs';

test('any file in a private directory needs the question, and a link in it is removed, not followed', { skip }, async t => {
  const made = await launch(t, { type: 'directory', outcome: 'done' });
  const outside = join(made.world.root, 'outside.txt');
  writeFileSync(outside, 'mine\n');
  mkdirSync(join(made.folder, 'sub'));
  symlinkSync(made.world.root, join(made.folder, 'sub', 'link'));
  const parent = made.connectParent({ answer: answering(KEEP, ALL) });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /- 1 file in the directory\nfile: sub\/link/);
  assert.deepEqual(parent.questions[0].requestedSchema.properties.choice.enum, [KEEP, ALL]);
  const result = await release(parent);
  assert.equal(result.status, 'released', JSON.stringify(result));
  assert.equal(existsSync(made.folder), false);
  assert.equal(readFileSync(outside, 'utf8'), 'mine\n');
});

for (const outcome of ['failed', 'abandoned']) {
  test(`row 2 asks before deleting an empty directory after ${outcome}`, { skip }, async t => {
    const made = await launch(t, { type: 'directory', outcome });
    const parent = made.connectParent();
    const result = await release(parent);
    assert.equal(result.status, 'needs_human', JSON.stringify(result));
    assert.match(parent.questions[0].message, new RegExp(outcome));
    assert.deepEqual([made.paneOpen(), made.hasFolder(), existsSync(made.brief)], [true, true, true]);
    assert.equal((await release(made.connectParent({ answer: answering(ALL) }))).status, 'released');
    assert.deepEqual([made.paneOpen(), made.hasFolder(), existsSync(made.brief)], [false, false, false]);
  });
}

test('a retry after approved worktree removal on a dependent branch finishes the brief', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const original = readFileSync(made.brief);
  writeFileSync(made.brief, 'changed');
  const parent = made.connectParent({ answer: answering(REMOVE_WORKTREE) });
  const choice = { builds_on: true, resources: 'remove_worktree' };
  const first = await release(parent, choice);
  assert.equal(first.status, 'kept', JSON.stringify(first));
  assert.deepEqual([made.hasFolder(), made.hasBranch(), existsSync(made.brief)], [false, true, true]);
  writeFileSync(made.brief, original);
  const second = await release(parent, choice);
  assert.equal(second.status, 'kept', JSON.stringify(second));
  assert.deepEqual([made.hasFolder(), made.hasBranch(), existsSync(made.brief)], [false, true, false]);
  assert.equal(parent.questions.length, 1);
});

test('row 1 keeps a brief and root after the worktree is gone', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const root = dirname(made.folder);
  const { dev, ino } = lstatSync(root, { bigint: true });
  writeRecord(made.world, record => {
    Object.assign(record.place, { root, root_identity: { device: String(dev), inode: String(ino) } });
    record.place.made.root = true;
  });
  made.world.git(made.world.repo, 'worktree', 'remove', made.folder);
  const parent = made.connectParent();
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await release(parent, { builds_on: true });
    assert.equal(result.status, 'kept', JSON.stringify(result));
    assert.deepEqual([made.paneOpen(), made.hasBranch(), existsSync(made.brief), existsSync(root)], [false, true, true, true]);
    assert.deepEqual(result.removed, []);
  }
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
      assert.deepEqual(why(result), type === 'directory'
        ? ['refused', 'the directory no longer belongs to this launch']
        : ['kept', 'the worktree folder no longer leads where it did'], JSON.stringify(result));
      assert.equal(lstatSync(made.folder).isSymbolicLink(), true);
      assert.equal(readlinkSync(made.folder), target);
      assert.equal(readFileSync(join(target, 'keep.txt'), 'utf8'), 'mine\n');
      assert.ok(existsSync(moved));
    });
  }
});

test('a branch that another checkout holds is not deleted', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  made.world.git(made.world.repo, 'worktree', 'remove', made.folder);
  made.world.git(made.world.repo, 'checkout', '--quiet', made.branch);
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
    writeFileSync(file, `#!/bin/sh\n: > ${quoted(marker)}\n`);
    await chmod(file, 0o755);
  }
  made.world.git(made.world.repo, 'config', 'core.fsmonitor', `: > ${quoted(marker)}`);
  made.world.git(made.world.repo, 'config', 'filter.probe.clean', `: > ${quoted(marker)}; cat`);
  made.world.git(made.world.repo, 'config', 'extensions.worktreeConfig', 'true');
  made.world.git(made.folder, 'config', '--worktree', 'filter.own.clean', `: > ${quoted(marker)}; cat`);
  writeFileSync(join(made.world.repo, '.git', 'info', 'attributes'), '* filter=probe\nREADME.md filter=own\n');
  // git has to read a file whose date changed through the filter to say whether it changed. the date changes after
  // the release's own reading, which refreshes what git holds of it.
  await aroundGit(made.world, 'worktree remove', { before: `touch -t 200001010000 ${quoted(join(made.folder, 'README.md'))} || exit 1` });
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
      const info = lstatSync(root, { bigint: true });
      const root_identity = { device: String(info.dev), inode: String(info.ino) };
      writeRecord(made.world, record => {
        Object.assign(record.place, { path: folder, real: folder, root, root_identity, brief: `${folder}.brief.md`, made: { ...record.place.made, root: true } });
      });
      writeFileSync(`${folder}.brief.md`, briefText({ path: folder }, LAUNCH));
      const result = await release(made.connectParent());
      assert.equal(existsSync(folder), false, JSON.stringify(result));
      assert.equal(existsSync(root), other);
      assert.equal(existsSync(`${folder}.brief.md`), false);
      if (other) assert.equal(readFileSync(join(root, 'other.txt'), 'utf8'), 'x');
    });
  }
});

// on POSIX neither a replacement nor a failed rmdir proves Windows left the caller's own folder.
const retained = (answer, made) => {
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.ok(answer.kept.some(entry => entry.what.endsWith(made.folder)));
  assert.deepEqual(readdirSync(made.folder), []);
  assert.deepEqual([existsSync(made.brief), made.records()], [true, [`${LAUNCH}.json`]]);
};

test('an empty replacement after failed worktree removal leaves the branch and brief alone', { skip }, async t => {
  const made = await launch(t, { kind: 'independent', outcome: 'merged' });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  await aroundGit(made.world, 'worktree remove', { after: `mkdir ${quoted(made.folder)} || exit 1; rc=255` });
  const answer = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
  retained(answer, made);
  assert.equal(made.hasBranch(), true);
  assert.doesNotMatch(made.world.git(made.world.repo, 'worktree', 'list'), /fix-retries/);
  rmdirSync(made.folder);
  const retry = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
  assert.equal(retry.status, 'released', JSON.stringify(retry));
  assert.deepEqual([made.hasBranch(), existsSync(made.brief)], [false, false]);
});

test('a failed directory removal on POSIX preserves the record even when the directory is empty', { skip }, async t => {
  const made = await launch(t, { kind: 'independent', type: 'directory' });
  const work = dirname(made.folder);
  writeFileSync(join(made.folder, 'notes.txt'), 'x');
  const { brief } = made;
  const original = readFileSync(brief);
  await chmod(work, 0o500);
  try {
    retained(await release(made.connectChild({ answer: answering(ALL) }), { target: 'self', outcome: 'done' }), made);
    assert.deepEqual(readFileSync(brief), original);
  }
  finally { await chmod(work, 0o700); }
  const retry = await release(made.connectChild(), { target: 'self', outcome: 'done' });
  assert.equal(retry.status, 'released', JSON.stringify(retry));
  assert.deepEqual([existsSync(made.folder), existsSync(brief)], [false, false]);
});
