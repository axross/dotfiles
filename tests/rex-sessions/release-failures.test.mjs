// what a release cannot open, read or remove is refused, answered or reported, and never passed over.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { createGit, gitFolders } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { movedTo } from '../../config/dot_agents/bin/rex-sessions/loss.mjs';
import { deleteBranch, removeRoot, removeWorktree } from '../../config/dot_agents/bin/rex-sessions/removal.mjs';
import { LAUNCH_MARK } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { createWorld, reported, skip } from './fixtures/harness.mjs';
import { aroundGit, LAUNCH, launch, readRecord, release, why } from './fixtures/release.mjs';

const ELSEWHERE = /no longer leads to the repository that was chosen/;
const gitOf = world => createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
// shell commands that put another repository where the launch's own was.
const swapped = (world, other) => `mv '${world.repo}' '${world.repo}-was'; ln -s '${other}' '${world.repo}'`;
const cloneOf = world => {
  const folder = join(world.root, 'other');
  execFileSync(world.realGit, ['clone', '--quiet', world.origin, folder], { env: world.env });
  return folder;
};

// one after another: some of these read what is written to standard error.
describe('release failures', () => {
  test('a launch whose repository path leads to another repository is left as it is', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const other = cloneOf(made.world);
    renameSync(made.world.repo, `${made.world.repo}-was`);
    symlinkSync(other, made.world.repo);
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'refused', JSON.stringify(answer));
    assert.match(answer.reason, ELSEWHERE);
    assert.deepEqual([made.paneOpen(), made.closed()], [true, false]);
    assert.ok(existsSync(made.brief.replace(made.world.repo, `${made.world.repo}-was`)));
    assert.equal(readRecord(made.world).release, undefined);
  });

  test('a repository that is swapped while the worktree is removed does not decide what became of the branch', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    await aroundGit(made.world, 'worktree remove', { after: swapped(made.world, cloneOf(made.world)) });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'refused', JSON.stringify(answer));
    assert.match(answer.reason, ELSEWHERE);
    assert.equal(readRecord(made.world).place.made.branch, true);
  });

  test('a repository that is swapped as a removal fails does not say that the worktree is gone', { skip }, async t => {
    const made = await launch(t, { kind: 'independent' });
    // an empty folder where the session's own was, as after a removal that could not delete the folder itself.
    await aroundGit(made.world, 'worktree remove', { before: `${swapped(made.world, cloneOf(made.world))}; mkdir -p '${made.folder}'; exit 1` });
    const answer = await release(made.connectChild(), { target: 'self', outcome: 'done' });
    assert.equal(answer.status, 'refused', JSON.stringify(answer));
    assert.match(answer.reason, ELSEWHERE);
    assert.equal(readRecord(made.world).place.made.folder, true);
  });

  test('a removal opens its repository anew, and refuses a path that leads elsewhere by then', { skip }, async t => {
    const world = await createWorld(t);
    const main = join(world.root, 'link');
    symlinkSync(cloneOf(world), main);
    const git = gitOf(world);
    const place = { main, path: join(main, 'gone'), real: join(main, 'gone'), branch: 'spare' };
    world.git(main, 'branch', 'spare');
    await assert.rejects(removeWorktree(git, place, 0, process.platform), ELSEWHERE);
    await assert.rejects(deleteBranch(git, place, world.git(main, 'rev-parse', 'spare'), process.platform), ELSEWHERE);
    assert.match(world.git(main, 'branch', '--list', 'spare'), /spare/);
  });

  test('a pane that rex fails to close is reported', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    made.world.update(state => { state.behaviour.close = 'fail'; });
    let answer;
    const written = await reported(t, async () => { answer = await release(made.connectParent()); });
    assert.deepEqual(why(answer), ['kept', 'the pane could not be proven closed, so everything is kept']);
    assert.ok(written.includes('rex-sessions: rex could not close a pane\n'), written.join(''));
  });

  test('a launch folder that cannot be removed is reported, and one that is not empty or gone is not', { skip }, async t => {
    const world = await createWorld(t);
    const [file, full] = [join(world.root, 'file'), join(world.root, 'full')];
    writeFileSync(file, 'x');
    mkdirSync(join(full, 'kept'), { recursive: true });
    assert.deepEqual(await reported(t, async () => {
      await removeRoot({ root: full });
      await removeRoot({ root: join(world.root, 'absent') });
    }), []);
    assert.deepEqual(await reported(t, () => removeRoot({ root: file })), ['rex-sessions: a launch folder cannot be removed\n']);
  });

  test('a list of worktrees, a hold on a branch and a pointer to a worktree that cannot be read stop the step', { skip }, async t => {
    const world = await createWorld(t);
    const git = gitOf(world);
    const repository = await git.open(world.repo);
    const gitDirectory = join(world.repo, '.git');
    writeFileSync(join(gitDirectory, 'worktrees'), 'x');
    await assert.rejects(gitFolders(repository), /ENOTDIR/);
    rmSync(join(gitDirectory, 'worktrees'));

    const folder = join(world.root, 'linked');
    world.git(world.repo, 'worktree', 'add', '--quiet', '-b', 'spare', folder);
    rmSync(folder, { recursive: true });
    const linked = join(gitDirectory, 'worktrees', 'linked');
    mkdirSync(join(linked, LAUNCH_MARK));
    await assert.rejects(movedTo({ path: folder, git_directory: linked }, LAUNCH), /EISDIR/);
    rmSync(join(gitDirectory, 'worktrees'), { recursive: true });

    mkdirSync(join(gitDirectory, 'rebase-merge', 'head-name'), { recursive: true });
    const tip = world.git(world.repo, 'rev-parse', 'spare');
    await assert.rejects(deleteBranch(git, { main: world.repo, branch: 'spare' }, tip, process.platform), /EISDIR/);
    assert.match(world.git(world.repo, 'branch', '--list', 'spare'), /spare/);
  });

  test('a folder that cannot be listed after a failed removal is reported beside git\'s own failure', { skip }, async t => {
    const made = await launch(t, { kind: 'independent' });
    await aroundGit(made.world, 'worktree remove', { before: `mv '${made.folder}' '${made.folder}-aside'; : > '${made.folder}'; exit 1` });
    let answer;
    const written = await reported(t, async () => { answer = await release(made.connectChild(), { target: 'self', outcome: 'done' }); });
    assert.deepEqual(why(answer), ['kept', 'git worktree failed: exit 1', 'the removal stopped before it was reached']);
    assert.ok(written.includes('rex-sessions: a workspace folder cannot be listed\n'), written.join(''));
  });
});
