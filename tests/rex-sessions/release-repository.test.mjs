// what a repository can hold that a release must neither run, nor miss, nor take for the launch's own.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { KEEP } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { choose, quoted, skip } from './fixtures/harness.mjs';
import { ALL, answering, aroundGit, BY_CALLER, CHOSEN, commit, everything, launch, NO_PULL_REQUEST, pulls, release, UNANSWERED, why } from './fixtures/release.mjs';

function source(world, name) {
  const folder = join(world.root, name);
  execFileSync(world.realGit, ['init', '--quiet', '--initial-branch=main', folder], { env: world.env });
  commit(world, folder, 'file', 'aaaa\n');
  return folder;
}

function addSubmodule(made, nested = false) {
  const { world, folder } = made;
  const outer = source(world, 'outer');
  if (nested) {
    world.git(outer, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', source(world, 'inner'), 'inner');
    world.git(outer, 'commit', '--quiet', '-m', 'add inner');
  }
  world.git(folder, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', outer, 'sub');
  if (nested) world.git(folder, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'update', '--init', '--recursive');
  world.git(folder, 'commit', '--quiet', '-m', 'add sub');
  return join(folder, 'sub');
}

describe('release and what a repository holds', { concurrency: 4 }, () => {
  test('staged work is not taken for a checkout that never ran, though no file is left', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'staged.txt'), 'x');
    made.world.git(made.folder, 'add', 'staged.txt');
    for (const name of readdirSync(made.folder)) if (name !== '.git') rmSync(join(made.folder, name), { recursive: true });
    const parent = made.connectParent();
    assert.deepEqual(why(await release(parent)), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /file: staged\.txt/);
    assert.equal(made.hasFolder(), true);
  });

  test('a program that the configuration names for signatures does not run', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const { world, folder } = made;
    const mark = join(world.root, 'ran');
    const program = join(world.root, 'gpg');
    writeFileSync(program, `#!/bin/sh\n: > ${quoted(mark)}\n`);
    await chmod(program, 0o755);
    // the second parent makes it a commit that a stash list can name.
    const index = world.git(folder, 'commit-tree', '-p', 'HEAD', '-m', 'index', 'HEAD^{tree}');
    const signed = execFileSync(world.realGit, ['-C', folder, 'hash-object', '-t', 'commit', '-w', '--stdin'], { env: world.env, input: [
      `tree ${world.git(folder, 'rev-parse', 'HEAD^{tree}')}`, `parent ${made.head()}`, `parent ${index}`, 'author T <t@e.invalid> 1 +0000', 'committer T <t@e.invalid> 1 +0000',
      'gpgsig -----BEGIN PGP SIGNATURE-----', ' ', ' abc', ' -----END PGP SIGNATURE-----', '', 'signed work', '',
    ].join('\n') }).toString().trim();
    world.git(folder, 'reset', '--quiet', '--hard', signed);
    world.git(folder, 'stash', 'store', '-m', `On ${made.branch}: put aside`, signed);
    world.git(world.repo, 'config', 'log.showSignature', 'true');
    world.git(world.repo, 'config', 'gpg.program', program);
    writeFileSync(join(folder, 'work.txt'), 'x');
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /put aside[\s\S]*signed work/);
    assert.equal(existsSync(mark), false);
  });

  test('a filter of a submodule\'s own configuration does not run, and the submodule goes only by choice', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const sub = addSubmodule(made);
    const { world } = made;
    const mark = join(world.root, 'ran');
    world.git(sub, 'config', 'filter.probe.clean', `: > ${quoted(mark)}; cat`);
    const gitDirectory = world.git(sub, 'rev-parse', '--absolute-git-dir');
    mkdirSync(join(gitDirectory, 'info'), { recursive: true });
    writeFileSync(join(gitDirectory, 'info', 'attributes'), '* filter=probe\n');
    writeFileSync(join(sub, 'file'), 'bbbb\n');
    const parent = made.connectParent({ answer: answering(KEEP, ALL) });
    assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
    assert.match(parent.questions[0].message, /submodule: sub/);
    const answer = await release(parent);
    assert.equal(answer.status, 'released', JSON.stringify(answer));
    assert.deepEqual([...everything(made), existsSync(mark)], [false, false, false, false]);
  });

  for (const nested of [false, true]) {
    test(`what changes inside a ${nested ? 'nested submodule' : 'submodule'} while the question is open is asked about again`, { skip }, async t => {
      const made = await launch(t, { outcome: 'done' });
      const sub = addSubmodule(made, nested);
      const inside = nested ? join(sub, 'inner') : sub;
      writeFileSync(join(inside, 'file'), 'bbbb\n');
      const parent = made.connectParent({ answer: answering(
        () => { writeFileSync(join(inside, 'file'), 'cccccc\n'); return choose(ALL); }, KEEP) });
      const answer = await release(parent);
      assert.deepEqual(why(answer), ['kept', CHOSEN]);
      assert.equal(parent.questions.length, 2);
      assert.equal(readFileSync(join(inside, 'file'), 'utf8'), 'cccccc\n');
    });
  }

  test('a submodule commit that is staged and not committed is a loss', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const sub = addSubmodule(made);
    made.world.git(sub, 'commit', '--quiet', '--allow-empty', '-m', 'more');
    made.world.git(made.folder, 'add', 'sub');
    const staged = made.world.git(sub, 'rev-parse', 'HEAD');
    const parent = made.connectParent();
    assert.deepEqual(why(await release(parent)), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /file: sub\n/);
    assert.equal(made.world.git(made.folder, 'rev-parse', ':sub'), staged);
  });

  test('files where a submodule belongs but none is checked out are named, not silently removed', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const sub = addSubmodule(made);
    made.world.git(made.folder, 'submodule', '--quiet', 'deinit', '-f', 'sub');
    writeFileSync(join(sub, 'notes.txt'), 'x');
    const parent = made.connectParent();
    assert.deepEqual(why(await release(parent)), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /file: sub\/notes\.txt/);
    assert.equal(readFileSync(join(sub, 'notes.txt'), 'utf8'), 'x');
  });

  test('a submodule that git is not run in is a loss that cannot be read, and changes in it are still noticed', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const sub = addSubmodule(made);
    made.world.git(sub, 'config', 'core.sshCommand', 'false');
    const parent = made.connectParent({ answer: answering(
      () => { writeFileSync(join(sub, 'late.txt'), 'x'); return choose(ALL); }, KEEP) });
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.equal(parent.questions.length, 2);
    assert.match(parent.questions[0].message, /submodule: sub \(cannot be read\)/);
    assert.equal(readFileSync(join(sub, 'late.txt'), 'utf8'), 'x');
  });

  test('a worktree whose folder is gone still holds its submodule repositories', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const sub = addSubmodule(made);
    const gitDirectory = made.world.git(sub, 'rev-parse', '--absolute-git-dir');
    const head = readFileSync(join(gitDirectory, 'HEAD'));
    rmSync(made.folder, { recursive: true });
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /submodule data of this worktree/);
    assert.deepEqual(readFileSync(join(gitDirectory, 'HEAD')), head);
  });

  test('what is staged or under way in a worktree whose folder is gone is named', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'staged.txt'), 'x');
    made.world.git(made.folder, 'add', 'staged.txt');
    const gitDirectory = made.world.git(made.folder, 'rev-parse', '--absolute-git-dir');
    const index = readFileSync(join(gitDirectory, 'index'));
    writeFileSync(join(gitDirectory, 'MERGE_HEAD'), `${made.base}\n`);
    rmSync(made.folder, { recursive: true });
    const parent = made.connectParent();
    assert.deepEqual(why(await release(parent)), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /a merge in progress[\s\S]*file: staged\.txt/);
    assert.equal(readFileSync(join(gitDirectory, 'MERGE_HEAD'), 'utf8'), `${made.base}\n`);
    assert.deepEqual(readFileSync(join(gitDirectory, 'index')), index);
  });

  test('a folder that has lost its .git file is not read as the repository around it', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'work.txt'), 'x');
    rmSync(join(made.folder, '.git'));
    const parent = made.connectParent({ answer: answering(ALL) });
    const answer = await release(parent);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /cannot be read/);
    assert.deepEqual(parent.questions, []);
    assert.equal(existsSync(join(made.folder, 'work.txt')), true);
  });

  test('a worktree that was moved is reported where it is, and keeps its brief', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const moved = join(made.world.root, 'moved');
    made.world.git(made.world.repo, 'worktree', 'move', made.folder, moved);
    for (const detach of [false, true]) {
      if (detach) made.world.git(moved, 'checkout', '--quiet', '--detach');
      const answer = await release(made.connectParent({ answer: answering(ALL) }), { resources: 'remove_all' });
      assert.equal(answer.status, 'kept', JSON.stringify(answer));
      assert.match(answer.kept[0].reason, /moved to .*\/moved/);
      assert.deepEqual([existsSync(moved), made.hasBranch(), existsSync(made.brief)], [true, true, true]);
    }
  });

  test('of two worktrees with one folder name, only the launch\'s own is reported as moved', { skip }, async t => {
    for (const isMoved of [false, true]) {
      await t.test(isMoved ? 'moved' : 'removed', async tt => {
        const made = await launch(tt, { outcome: 'done', withNamesake: true });
        const { world, folder } = made;
        if (isMoved) world.git(world.repo, 'worktree', 'move', folder, join(world.root, 'moved'));
        else world.git(world.repo, 'worktree', 'remove', folder);
        const answer = await release(made.connectParent());
        assert.equal(answer.status, 'kept', JSON.stringify(answer));
        if (isMoved) assert.match(answer.kept[0].reason, /moved to .*\/moved,/);
        else assert.deepEqual(why(answer), ['kept', NO_PULL_REQUEST]);
        assert.deepEqual([existsSync(made.brief), existsSync(made.namesake)], [isMoved, true]);
      });
    }
  });

  test('an open pull request from the branch of a fork that is a remote counts', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    made.world.git(made.world.repo, 'remote', 'add', 'fork', 'https://github.com/forker/widgets.git');
    pulls(made.world, { state: 'OPEN', head: made.head(), owner: 'forker' });
    const parent = made.connectParent();
    assert.deepEqual(why(await release(parent)), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /the pull request is open/);
    assert.deepEqual(everything(made), [true, true, true]);
  });

  test('a worktree at the launch\'s path that is on another branch is not the launch\'s, and stays', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    made.world.git(made.world.repo, 'worktree', 'remove', '--force', made.folder);
    made.world.git(made.world.repo, 'worktree', 'add', '--quiet', '-b', 'someone-else', made.folder);
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /on the branch someone-else/);
    assert.deepEqual(parent.questions, []);
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
  });

  for (const name of ['rebasing', 'bisecting']) {
    test(`a branch that a checkout is ${name} is not deleted`, { skip }, async t => {
      const made = await launch(t, { outcome: 'merged' });
      commit(made.world, made.folder, 'feature.txt');
      commit(made.world, made.folder, 'more.txt');
      pulls(made.world, { state: 'MERGED', head: made.head() });
      made.world.git(made.world.repo, 'worktree', 'remove', made.folder);
      const other = join(made.world.root, 'other');
      made.world.git(made.world.repo, 'worktree', 'add', '--quiet', other, made.branch);
      const gitDirectory = made.world.git(other, 'rev-parse', '--absolute-git-dir');
      if (name === 'rebasing') {
        assert.throws(() => made.world.git(other, 'rebase', '--quiet', '--exec', 'false', 'HEAD~1'), { status: 1 });
        assert.equal(readFileSync(join(gitDirectory, 'rebase-merge', 'head-name'), 'utf8').trim(), `refs/heads/${made.branch}`);
      } else {
        made.world.git(other, 'bisect', 'start', 'HEAD', 'HEAD~2');
        assert.equal(readFileSync(join(gitDirectory, 'BISECT_START'), 'utf8').trim(), made.branch);
      }
      assert.equal(made.world.git(other, 'rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD');
      const answer = await release(made.connectParent());
      assert.deepEqual(why(answer), ['kept', 'it moved, or a checkout has it checked out, rebases it or bisects it']);
      assert.equal(made.hasBranch(), true);
    });
  }

  test('a listing above the ordinary output limit still permits release, and keeping skips the listing', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const { world, folder } = made;
    const blob = world.git(folder, 'hash-object', '-w', 'README.md');
    const paths = Array.from({ length: 10_000 }, (_, index) => `${['a', 'b', 'c', 'd'].map(part => part.repeat(220)).join('/')}/${index}`);
    const feed = (args, input) => execFileSync(world.realGit, ['-C', folder, ...args], { env: world.env, input, maxBuffer: 1 << 26 });
    feed(['update-index', '--index-info'], paths.map(path => `100644 ${blob}\t${path}\n`).join(''));
    feed(['update-index', '--skip-worktree', '--stdin'], paths.join('\n'));
    feed(['commit', '--quiet', '-m', 'many']);
    const noListing = join(world.root, 'no-listing');
    await aroundGit(world, 'ls-files', { before: `[ ! -e ${quoted(noListing)} ] || exit 1` });
    writeFileSync(noListing, '');
    const parent = made.connectParent({ answer: answering(ALL) });
    const kept = await release(parent, { resources: 'keep_all' });
    assert.deepEqual(why(kept), ['kept', BY_CALLER]);
    assert.deepEqual(parent.questions, []);
    assert.equal(made.hasFolder(), true);
    rmSync(noListing);
    const answer = await release(parent, { resources: 'remove_all' });
    assert.equal(answer.status, 'released', JSON.stringify(answer));
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [false, false]);
  });
});
