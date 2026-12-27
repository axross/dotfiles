// how what was chosen is removed: only what the launch made, and only where it still is.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { answering, launch, release } from './fixtures/release.mjs';

const ALL = 'remove everything named';

const everything = made => [made.paneOpen(), made.hasFolder(), made.hasBranch()];

test('any file in a private directory needs the question, and a link in it is removed, not followed', { skip }, async t => {
  const made = await launch(t, { type: 'directory', outcome: 'done' });
  const outside = join(made.world.root, 'outside.txt');
  writeFileSync(outside, 'mine\n');
  mkdirSync(join(made.folder, 'sub'));
  symlinkSync(made.world.root, join(made.folder, 'sub', 'link'));
  const parent = made.connectParent({ answer: answering('keep', ALL) });
  assert.equal((await release(parent)).status, 'kept');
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
      assert.notEqual(result.status, 'released', JSON.stringify(result));
      assert.equal(readFileSync(join(target, 'keep.txt'), 'utf8'), 'mine\n');
      assert.ok(existsSync(moved));
    });
  }
});

test('a branch that another checkout holds is not deleted', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  made.world.git(made.folder, 'checkout', '--quiet', '-b', 'other');
  made.world.git(made.world.repo, 'checkout', '--quiet', 'fix/retries');
  const result = await release(made.connectParent(), { resources: 'keep_branch' });
  assert.equal(result.status, 'kept', JSON.stringify(result));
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
  writeFileSync(join(made.world.repo, '.git', 'info', 'attributes'), '* filter=probe\n');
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
