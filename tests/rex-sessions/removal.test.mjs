import assert from 'node:assert/strict';
import { appendFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import test from 'node:test';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { directoryLoss, worktreeState } from '../../config/dot_agents/bin/rex-sessions/loss.mjs';
import { removeDirectory, removeWorktree } from '../../config/dot_agents/bin/rex-sessions/removal.mjs';
import { LAUNCH_MARK, deleteBranch, removeBrief, removeRoot } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { quoted, skip } from './fixtures/harness.mjs';
import { LAUNCH, aroundGit, launch, readRecord } from './fixtures/release.mjs';

const keysOf = state => new Set(state.things.map(entry => entry.key));

async function setup(t, options) {
  const made = await launch(t, options);
  const { world } = made;
  const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
  const { place } = readRecord(world);
  return { ...made, place, git };
}

test('an owned worktree goes before its branch, and a changed tip stays', { skip }, async t => {
  const made = await setup(t);
  const { git, place, base, world, folder } = made;
  assert.equal(await deleteBranch(git, place, base, LAUNCH), false);
  writeFileSync(join(folder, 'note'), 'first');
  const keys = keysOf(await worktreeState(git, place, LAUNCH));
  writeFileSync(join(folder, 'note'), 'second');
  await assert.rejects(removeWorktree(git, place, LAUNCH, keys), /losses changed/);
  assert.equal(readFileSync(join(folder, 'note'), 'utf8'), 'second');
  const approved = keysOf(await worktreeState(git, place, LAUNCH));
  await removeWorktree(git, place, LAUNCH, approved);
  assert.equal(made.hasFolder(), false);
  world.git(world.repo, 'commit', '--allow-empty', '-m', 'advance');
  const tip = world.git(world.repo, 'rev-parse', 'HEAD');
  world.git(world.repo, 'branch', '-f', made.branch, tip);
  assert.equal(await deleteBranch(git, place, base, LAUNCH), false);
  assert.equal(made.head(), tip);
  assert.equal(await deleteBranch(git, place, tip, LAUNCH), true);
  assert.equal(made.hasBranch(), false);
});

test('a branch recreated at the same tip and a pre-existing branch stay', { skip }, async t => {
  for (const existing of [true, false]) {
    const made = await setup(t, { existing });
    const { git, place, base, world, branch } = made;
    await removeWorktree(git, place, LAUNCH, new Set());
    if (!existing) {
      world.git(world.repo, 'branch', '-m', branch, 'saved');
      world.git(world.repo, 'branch', branch, base);
    }
    assert.equal(await deleteBranch(git, place, base, LAUNCH), false);
    assert.equal(made.head(), base);
  }
});

for (const operation of ['rebase', 'bisect']) {
  test(`a detached checkout during ${operation} keeps the launch branch`, { skip }, async t => {
    const { world, git, place, branch, head } = await setup(t);
    await removeWorktree(git, place, LAUNCH, new Set());
    const other = join(world.root, 'other');
    world.git(world.repo, 'worktree', 'add', '--quiet', other, branch);
    for (const message of ['first', 'second']) world.git(other, 'commit', '--allow-empty', '-m', message);
    const tip = head();
    if (operation === 'rebase') {
      assert.throws(() => world.git(other, 'rebase', '--exec', 'false', 'HEAD^'));
    } else {
      world.git(other, 'bisect', 'start', 'HEAD', 'HEAD~2');
    }
    assert.equal(world.git(other, 'rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD');
    assert.equal(await deleteBranch(git, place, tip, LAUNCH), false);
    assert.equal(head(), tip);
    world.git(other, operation, operation === 'rebase' ? '--abort' : 'reset');
    world.git(other, 'switch', '--detach');
    assert.equal(await deleteBranch(git, place, tip, LAUNCH), true);
  });
}

test('a changed launch mark or a replacement at the old worktree path prevents removal', { skip }, async t => {
  const made = await setup(t);
  const { git, place, world, folder } = made;
  const mark = join(place.git_directory, LAUNCH_MARK);
  writeFileSync(mark, 'another launch\n');
  await assert.rejects(removeWorktree(git, place, LAUNCH, new Set()), /launch mark/);
  writeFileSync(mark, LAUNCH + '\n');
  world.git(world.repo, 'worktree', 'remove', folder);
  mkdirSync(folder);
  await assert.rejects(removeWorktree(git, place, LAUNCH, new Set()), /registration/);
  assert.ok(made.hasFolder());
});

test('a locked worktree requires approval of the current lock', { skip }, async t => {
  const { world, folder, git, place, hasFolder } = await setup(t);
  world.git(world.repo, 'worktree', 'lock', '--reason', 'review', folder);
  await assert.rejects(removeWorktree(git, place, LAUNCH, new Set()), /losses changed/);
  assert.ok(hasFolder());
  await removeWorktree(git, place, LAUNCH, keysOf(await worktreeState(git, place, LAUNCH)));
  assert.equal(hasFolder(), false);
});

test('an empty submodule namespace needs no approval on a clean worktree', { skip }, async t => {
  const { git, place, hasFolder } = await setup(t);
  mkdirSync(join(place.git_directory, 'modules', 'vendor'), { recursive: true });
  const state = await worktreeState(git, place, LAUNCH);
  assert.equal(state.isClean, true);
  assert.deepEqual(state.things, []);
  await removeWorktree(git, place, LAUNCH, new Set());
  assert.equal(hasFolder(), false);
});

test('a private directory can be removed when the state root has a doubled slash', { skip }, async t => {
  const { world, place, hasFolder } = await setup(t, { type: 'directory' });
  const stateRoot = `${dirname(world.stateRoot)}//${basename(world.stateRoot)}`;
  await removeDirectory(place, stateRoot, new Set());
  assert.equal(hasFolder(), false);
});

test('a different launch area keeps the directory and its approved file', { skip }, async t => {
  const { world, folder, place } = await setup(t, { type: 'directory' });
  const note = join(folder, 'note');
  writeFileSync(note, 'keep');
  const keys = keysOf(await directoryLoss(place));
  await assert.rejects(removeDirectory(place, join(world.root, 'other'), keys), /outside the launch area/);
  assert.equal(readFileSync(note, 'utf8'), 'keep');
});

test('a private directory keeps new files and never follows a link during removal', { skip }, async t => {
  const { world, folder, place, hasFolder } = await setup(t, { type: 'directory' });
  const nested = join(folder, 'sub');
  mkdirSync(nested);
  const outside = join(world.root, 'outside');
  writeFileSync(outside, 'safe');
  symlinkSync(outside, join(nested, 'link'));
  const approved = keysOf(await directoryLoss(place));
  writeFileSync(join(folder, 'new'), 'added later');
  await assert.rejects(removeDirectory(place, world.stateRoot, approved), /losses changed/);
  assert.ok(existsSync(join(nested, 'link')));
  await removeDirectory(place, world.stateRoot, keysOf(await directoryLoss(place)));
  assert.equal(hasFolder(), false);
  assert.equal(readFileSync(outside, 'utf8'), 'safe');
});

test('a replacement directory at the same path stays even if empty', { skip }, async t => {
  const { world, folder, place, hasFolder } = await setup(t, { type: 'directory' });
  renameSync(folder, folder + '-saved');
  mkdirSync(folder);
  await assert.rejects(removeDirectory(place, world.stateRoot, new Set()), /no longer belongs/);
  assert.ok(hasFolder());
});

test('both approved hard links in a private directory are removed', { skip }, async t => {
  const { world, folder, place, hasFolder } = await setup(t, { type: 'directory' });
  const first = join(folder, 'first');
  writeFileSync(first, 'shared');
  linkSync(first, join(folder, 'second'));
  const state = await directoryLoss(place);
  assert.deepEqual(state.things.map(entry => entry.name).sort(), ['first', 'second']);
  await removeDirectory(place, world.stateRoot, keysOf(state));
  assert.equal(hasFolder(), false);
});

test('only the matching brief and an empty launch root go', { skip }, async t => {
  const { place, brief, world } = await setup(t);
  await removeBrief(place, 'another');
  assert.ok(existsSync(brief));
  const original = readFileSync(brief, 'utf8');
  writeFileSync(brief, original + 'unsaved notes');
  await removeBrief(place, LAUNCH);
  assert.equal(readFileSync(brief, 'utf8'), original + 'unsaved notes');
  writeFileSync(brief, original);
  await removeBrief(place, LAUNCH);
  assert.equal(existsSync(brief), false);
  const root = join(world.root, 'parent');
  const child = join(root, 'child');
  mkdirSync(child, { recursive: true });
  const info = lstatSync(root, { bigint: true });
  const target = { path: child, real: child, root, root_identity: { device: String(info.dev), inode: String(info.ino) }, made: { root: true } };
  await removeRoot(target);
  assert.ok(existsSync(child));
  renameSync(child, join(world.root, 'other'));
  await removeRoot(target);
  assert.equal(existsSync(root), false);
});

const wrappedGit = world => createGit({ executable: join(world.stubs, 'git'), env: world.env, emptyHooks: join(world.root, 'no-hooks') });

test('a file added while reopening a dirty worktree survives', { skip }, async t => {
  const { world, folder, place, git } = await setup(t);
  writeFileSync(join(folder, 'approved'), 'yes');
  const keys = keysOf(await worktreeState(git, place, LAUNCH));
  const late = join(folder, 'late');
  await aroundGit(world, 'config --list', {
    after: `if [ "$2" = ${quoted(folder)} ]; then if [ -f ${quoted(join(world.root, 'seen'))} ]; then echo new > ${quoted(late)}; else touch ${quoted(join(world.root, 'seen'))}; fi; fi`,
  });
  await assert.rejects(removeWorktree(wrappedGit(world), place, LAUNCH, keys), /losses changed|worktree changed/);
  assert.equal(readFileSync(late, 'utf8'), 'new\n');
  assert.ok(existsSync(join(folder, 'approved')));
});

test('a symbolic ref swapped in during branch deletion cannot delete its target', { skip }, async t => {
  const { world, git, place, base, branch } = await setup(t);
  await removeWorktree(git, place, LAUNCH, new Set());
  const proof = join(world.root, 'swapped');
  await aroundGit(world, 'update-ref', {
    before: `${quoted(world.realGit)} -C ${quoted(world.repo)} symbolic-ref ${quoted('refs/heads/' + branch)} refs/heads/main && touch ${quoted(proof)}`,
  });
  await deleteBranch(wrappedGit(world), place, base, LAUNCH);
  assert.ok(existsSync(proof));
  assert.equal(world.git(world.repo, 'rev-parse', 'refs/heads/main'), base);
});

test('a relative gitdir still identifies a missing checkout', { skip }, async t => {
  const { world, git, place, folder } = await setup(t);
  renameSync(folder, join(world.root, 'aside'));
  writeFileSync(join(place.git_directory, 'gitdir'), relative(place.git_directory, join(folder, '.git')) + '\n');
  await removeWorktree(git, place, LAUNCH, new Set());
  assert.equal(existsSync(place.git_directory), false);
});

test('a replacement parent directory stays', { skip }, async t => {
  const { world } = await setup(t);
  const root = join(world.root, 'parent');
  mkdirSync(root);
  const info = lstatSync(root, { bigint: true });
  renameSync(root, root + '-saved');
  mkdirSync(root);
  const path = join(root, 'child');
  await removeRoot({ root, path, real: path, root_identity: { device: String(info.dev), inode: String(info.ino) }, made: { root: true } });
  assert.ok(existsSync(root));
});

test('a staged change during the final inventory survives even when the working file stays unchanged', { skip }, async t => {
  const { world, git, place, folder } = await setup(t);
  const file = join(folder, 'note');
  writeFileSync(file, 'new staged contents');
  const blob = world.git(folder, 'hash-object', '-w', file);
  writeFileSync(file, 'original contents');
  world.git(folder, 'add', 'note');
  const keys = keysOf(await worktreeState(git, place, LAUNCH));
  const seen = quoted(join(world.root, "first stash's marker"));
  await aroundGit(world, 'stash list', {
    after: `if [ -f ${seen} ]; then ${quoted(world.realGit)} -C ${quoted(folder)} update-index --cacheinfo 100644,${blob},note; else touch ${seen}; fi`,
  });
  await assert.rejects(removeWorktree(wrappedGit(world), place, LAUNCH, keys), /changed during the final check/);
  assert.equal(world.git(folder, 'show', ':note'), 'new staged contents');
  assert.equal(readFileSync(file, 'utf8'), 'original contents');
});

test('an active index lock prevents worktree removal', { skip }, async t => {
  const { git, place, hasFolder } = await setup(t);
  writeFileSync(join(place.git_directory, 'index.lock'), 'in progress');
  await assert.rejects(removeWorktree(git, place, LAUNCH, new Set()), /index is locked/);
  assert.ok(hasFolder());
});

for (const type of ['worktree', 'directory']) {
  test(`a linked checkout from another repository blocks removal of the whole ${type}`, { skip }, async t => {
    const { world, git, place, folder } = await setup(t, { type });
    const foreign = join(world.root, 'foreign');
    const nested = join(folder, 'nested');
    const sibling = join(folder, 'approved');
    writeFileSync(sibling, 'approved');
    world.git(world.root, 'clone', '--quiet', world.origin, foreign);
    world.git(foreign, 'worktree', 'add', '--quiet', '-b', 'other', nested);
    const note = join(nested, 'README.md');
    writeFileSync(note, 'uncommitted');
    if (type === 'worktree') {
      appendFileSync(join(world.repo, '.git', 'info', 'exclude'), '\n/nested/\n');
      assert.equal(world.git(folder, 'check-ignore', 'nested/README.md'), 'nested/README.md');
    }
    const registrations = () => world.git(foreign, 'worktree', 'list', '--porcelain');
    const before = registrations();
    assert.ok(before.includes(`worktree ${nested}`));
    const state = type === 'worktree' ? await worktreeState(git, place, LAUNCH) : await directoryLoss(place);
    assert.ok(state.things.some(entry => entry.name === 'approved'));
    const keys = keysOf(state);
    const removal = type === 'worktree' ? removeWorktree(git, place, LAUNCH, keys) : removeDirectory(place, world.stateRoot, keys);
    await assert.rejects(removal, /nested checkout/);
    assert.equal(readFileSync(sibling, 'utf8'), 'approved');
    assert.equal(readFileSync(note, 'utf8'), 'uncommitted');
    assert.equal(registrations(), before);
    assert.equal(world.git(nested, 'status', '--porcelain'), 'M README.md');
  });
}

test('an initialized submodule can go with its worktree after approval of all losses', { skip }, async t => {
  const { world, git, place, folder, hasFolder } = await setup(t);
  world.git(folder, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', world.origin, 'vendor/lib');
  const module = join(folder, 'vendor', 'lib');
  assert.equal(world.git(module, 'rev-parse', '--show-toplevel'), module);
  const state = await worktreeState(git, place, LAUNCH);
  assert.ok(state.things.some(entry => entry.kind === 'submodule' && entry.name === 'vendor/lib'));
  await removeWorktree(git, place, LAUNCH, keysOf(state));
  assert.equal(hasFolder(), false);
  assert.equal(world.git(world.repo, 'rev-parse', 'HEAD'), world.git(world.origin, 'rev-parse', 'HEAD'));
});
