// exercise the last checks before git or the filesystem removes a resource.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { directoryLoss, worktreeState } from '../../config/dot_agents/bin/rex-sessions/loss.mjs';
import { deleteBranch, removeBrief, removeDirectory, removeRoot, removeWorktree } from '../../config/dot_agents/bin/rex-sessions/removal.mjs';
import { LAUNCH_MARK } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { skip } from './fixtures/harness.mjs';
import { LAUNCH, launch, readRecord } from './fixtures/release.mjs';

const keysOf = state => new Set(state.things.map(entry => entry.key));

async function setup(t, options) {
  const made = await launch(t, { github: false, ...options });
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

test('only the matching brief and an empty launch root go', { skip }, async t => {
  const { place, brief, world } = await setup(t);
  await removeBrief(place, 'another');
  assert.ok(existsSync(brief));
  await removeBrief(place, LAUNCH);
  assert.equal(existsSync(brief), false);
  const root = join(world.root, 'parent');
  const child = join(root, 'child');
  mkdirSync(child, { recursive: true });
  const target = { path: child, root, made: { root: true } };
  await removeRoot(target);
  assert.ok(existsSync(child));
  renameSync(child, join(world.root, 'other'));
  await removeRoot(target);
  assert.equal(existsSync(root), false);
});
