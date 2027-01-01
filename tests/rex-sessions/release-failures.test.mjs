// what a release cannot open, read or remove is refused, answered or reported, and never passed over.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { createGit, gitFolders } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { movedTo } from '../../config/dot_agents/bin/rex-sessions/loss.mjs';
import { removeWorktree } from '../../config/dot_agents/bin/rex-sessions/removal.mjs';
import { deleteBranch, LAUNCH_MARK, removeRoot } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { createWorld, quoted, reported, skip } from './fixtures/harness.mjs';
import { aroundGit, directoryIdentity, everything, LAUNCH, launch, merged, readRecord, release, why } from './fixtures/release.mjs';

const ELSEWHERE = /no longer leads to the repository that was chosen/;
const gitOf = world => createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
const savedRepo = world => `${world.repo}-was`;

function cloneOf(world) {
  const folder = join(world.root, 'other');
  world.git(world.root, 'clone', '--quiet', world.origin, folder);
  return folder;
}

// put another repository at the launch's path during the git call.
function swapped(world) {
  const other = cloneOf(world);
  return `mv ${quoted(world.repo)} ${quoted(savedRepo(world))} && ln -s ${quoted(other)} ${quoted(world.repo)}`;
}

function assertOriginalKept(made, { isRemoved = false } = {}) {
  assert.equal(made.world.git(savedRepo(made.world), 'rev-parse', `refs/heads/${made.branch}`), made.base);
  const folder = made.folder.replace(made.world.repo, savedRepo(made.world));
  if (isRemoved) assert.equal(existsSync(folder), false);
  else assert.equal(readFileSync(join(folder, 'README.md'), 'utf8'), 'work\n');
}

// one after another: some of these read what is written to standard error.
describe('release failures', () => {
  test('a launch whose repository path leads to another repository is left as it is', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const other = cloneOf(made.world);
    const brief = readFileSync(made.brief);
    renameSync(made.world.repo, savedRepo(made.world));
    symlinkSync(other, made.world.repo);
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'refused', JSON.stringify(answer));
    assert.match(answer.reason, ELSEWHERE);
    assert.deepEqual([made.paneOpen(), made.closed()], [true, false]);
    assert.deepEqual(readFileSync(made.brief.replace(made.world.repo, savedRepo(made.world))), brief);
    assertOriginalKept(made);
    assert.equal(readRecord(made.world).release, undefined);
  });

  test('a repository that is swapped while the worktree is removed does not decide what became of the branch', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    await aroundGit(made.world, 'worktree remove', { after: swapped(made.world) });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.reason, ELSEWHERE);
    assert.match(answer.closed[0].what, /pane Trace retries/);
    assert.match(answer.removed[0].what, /worktree/);
    assert.equal(readRecord(made.world).place.made.branch, true);
    assertOriginalKept(made, { isRemoved: true });
  });

  test('a repository that is swapped as a removal fails does not say that the worktree is gone', { skip }, async t => {
    const made = await launch(t, { kind: 'independent' });
    // an empty folder where the session's own was, as after a removal that could not delete the folder itself.
    await aroundGit(made.world, 'worktree remove', { before: `${swapped(made.world)} && mkdir -p ${quoted(made.folder)}; exit 1` });
    const answer = await release(made.connectChild(), { target: 'self', outcome: 'done' });
    assert.equal(answer.status, 'refused', JSON.stringify(answer));
    assert.match(answer.reason, ELSEWHERE);
    assert.equal(readRecord(made.world).place.made.folder, true);
    assert.deepEqual(readdirSync(made.folder), []);
    assertOriginalKept(made);
  });

  test('an unreadable message after removal leaves the effects visible and cleanup retryable', { skip }, async t => {
    const made = await merged(t);
    const sent = await made.connectChild().call('send_message', {
      message: { type: 'report', outcome: 'merged', text: 'Traced it.' },
    });
    const file = join(made.world.stateRoot, 'messages', `${sent.message_id}.json`);
    const original = readFileSync(file);
    await aroundGit(made.world, 'worktree remove', { after: `printf '{' > ${quoted(file)}` });
    const parent = made.connectParent();
    const first = await release(parent);
    assert.equal(first.status, 'kept', JSON.stringify(first));
    assert.match(first.reason, /message file is unreadable/);
    assert.match(first.closed[0].what, /pane Trace retries/);
    assert.match(first.removed.map(entry => entry.what).join('\n'), /worktree .*fix-retries\n.*branch fix\/retries/);
    assert.deepEqual(everything(made), [false, false, false]);
    assert.equal(readFileSync(file, 'utf8'), '{');
    assert.ok(readRecord(made.world));

    writeFileSync(file, original);
    const retry = await release(parent);
    assert.equal(retry.status, 'released', JSON.stringify(retry));
    assert.deepEqual([retry.closed, retry.removed, made.records(), made.world.messages()], [[], [], [], []]);
  });

  test('a failed self-release after removal warns that the working directory is gone', { skip }, async t => {
    const made = await merged(t, { kind: 'independent' });
    const file = join(made.world.stateRoot, 'messages', 'msg-0123456789abcdef.json');
    mkdirSync(join(made.world.stateRoot, 'messages'), { recursive: true });
    await aroundGit(made.world, 'worktree remove', { after: `printf '{' > ${quoted(file)}` });
    const answer = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.reason, /message file is unreadable/);
    assert.match(answer.tell, /Your folder is gone/);
    assert.doesNotMatch(answer.tell, /Close this session/);
    assert.deepEqual(everything(made), [true, false, false]);
    assert.equal(readFileSync(file, 'utf8'), '{');
    assert.ok(readRecord(made.world));
  });

  test('a removal opens its repository anew, and refuses a path that leads elsewhere by then', { skip }, async t => {
    const world = await createWorld(t);
    const main = join(world.root, 'link');
    symlinkSync(cloneOf(world), main);
    const git = gitOf(world);
    const place = { main, path: join(main, 'gone'), real: join(main, 'gone'), branch: 'spare', made: { branch: true, folder: true }, new_branch: true };
    world.git(main, 'branch', 'spare');
    await assert.rejects(removeWorktree(git, place, LAUNCH, new Set(), process.platform), ELSEWHERE);
    await assert.rejects(deleteBranch(git, place, world.git(main, 'rev-parse', 'spare'), LAUNCH, process.platform), ELSEWHERE);
    assert.match(world.git(main, 'branch', '--list', 'spare'), /spare/);
  });

  test('a pane that rex fails to close is reported', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    made.world.update(state => { state.behaviour.close = 'fail'; });
    let answer;
    const written = await reported(t, async () => { answer = await release(made.connectParent()); });
    assert.deepEqual(why(answer), ['kept', 'the pane could not be proven closed, so everything is kept']);
    assert.ok(written.includes('rex-sessions: rex could not close a pane\n'), written.join(''));
    assert.deepEqual(everything(made), [true, true, true]);
    assert.ok(existsSync(made.brief));
    assert.ok(readRecord(made.world));
  });

  test('a launch folder that cannot be removed is reported, while nonempty and missing folders stay quiet', { skip: skip || process.getuid?.() === 0 }, async t => {
    const world = await createWorld(t);
    const full = join(world.root, 'full');
    mkdirSync(join(full, 'kept'), { recursive: true });
    const placeFor = root => {
      const path = join(root, 'child');
      return { root, path, real: path, made: { root: true }, root_identity: directoryIdentity(root) };
    };
    const place = placeFor(full);
    const absent = join(world.root, 'absent');
    const missingChild = join(absent, 'child');
    assert.deepEqual(await reported(t, async () => {
      await removeRoot(place);
      await removeRoot({ ...place, root: absent, path: missingChild, real: missingChild });
    }), []);
    assert.ok(existsSync(join(full, 'kept')));
    const parent = join(world.root, 'parent');
    mkdirSync(parent);
    const root = join(parent, 'root');
    mkdirSync(root);
    const target = placeFor(root);
    await chmod(parent, 0o500);
    try {
      assert.deepEqual(await reported(t, () => removeRoot(target)), ['rex-sessions: a launch folder cannot be removed\n']);
      assert.ok(existsSync(root));
    } finally { await chmod(parent, 0o700); }
  });

  test('a list of worktrees, a hold on a branch and a pointer to a worktree that cannot be read stop the step', { skip }, async t => {
    const world = await createWorld(t);
    const git = gitOf(world);
    const repository = await git.open(world.repo);
    const gitDirectory = join(world.repo, '.git');
    writeFileSync(join(gitDirectory, 'worktrees'), 'x');
    await assert.rejects(gitFolders(repository), /ENOTDIR/);
    assert.equal(readFileSync(join(gitDirectory, 'worktrees'), 'utf8'), 'x');
    rmSync(join(gitDirectory, 'worktrees'));

    const folder = join(world.root, 'linked');
    world.git(world.repo, 'worktree', 'add', '--quiet', '-b', 'spare', folder);
    rmSync(folder, { recursive: true });
    const linked = join(gitDirectory, 'worktrees', 'linked');
    const place = { path: folder, git_directory: linked, made: { folder: true } };
    const mark = join(linked, LAUNCH_MARK);
    mkdirSync(mark);
    assert.equal(await movedTo(place, LAUNCH), null);
    rmSync(mark, { recursive: true });
    writeFileSync(mark, `${LAUNCH}\n`);
    const pointer = join(linked, 'gitdir');
    rmSync(pointer);
    mkdirSync(pointer);
    await assert.rejects(movedTo(place, LAUNCH), /EISDIR/);
    rmSync(join(gitDirectory, 'worktrees'), { recursive: true });

    mkdirSync(join(gitDirectory, 'rebase-merge', 'head-name'), { recursive: true });
    const tip = world.git(world.repo, 'rev-parse', 'spare');
    await assert.rejects(deleteBranch(git, { main: world.repo, branch: 'spare', new_branch: true, made: { branch: true } }, tip, LAUNCH, process.platform), /EISDIR/);
    assert.equal(world.git(world.repo, 'rev-parse', 'spare'), tip);
  });

  test('a folder that cannot be listed after a failed removal is reported beside git\'s own failure', { skip }, async t => {
    const made = await launch(t, { kind: 'independent' });
    const aside = `${made.folder}-aside`;
    await aroundGit(made.world, 'worktree remove', { before: `mv ${quoted(made.folder)} ${quoted(aside)} && : > ${quoted(made.folder)}; exit 1` });
    let answer;
    const written = await reported(t, async () => { answer = await release(made.connectChild(), { target: 'self', outcome: 'done' }); });
    assert.deepEqual(why(answer), ['kept', 'git worktree failed: exit 1', 'the removal stopped before it was reached']);
    assert.ok(written.includes('rex-sessions: a workspace folder cannot be listed\n'), written.join(''));
    assert.equal(readFileSync(join(aside, 'README.md'), 'utf8'), 'work\n');
    assert.equal(made.head(), made.base);
    assert.equal(readRecord(made.world).place.made.folder, true);
  });
});
