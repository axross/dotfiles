// removes what a launch made, one thing at a time, and only as its record says. never a remote branch, and no
// hook or configured program runs.
import { lstat, readdir, rmdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { redact, Refusal } from './errors.mjs';
import { currentFileLoss, directoryLoss, gitFileOf, hasFileLoss, stampOf, worktreeState } from './loss.mjs';
import { pathFor, realPath, isSamePath } from './platform.mjs';
import { assertOwnedDirectory, exists, gitDirectoryOf, ownershipFailure } from './workspace.mjs';

const REDIRECTED = 'the worktree folder no longer leads where it did';

function requireApproval(things, keys) {
  if (things.some(thing => !keys.has(thing.key))) throw new Refusal('the losses changed before removal');
}

export function blockerOf(state, place) {
  if (state.movedTo) return `it was moved to ${redact(state.movedTo)}, so it is not removed`;
  if (state.isRedirected) return REDIRECTED;
  // a checkout that someone made at this path since is on a branch of its own.
  if (state.tree?.branch && state.tree.branch !== `refs/heads/${place.branch}`) {
    return `it is on the branch ${redact(state.tree.branch.replace(/^refs\/heads\//, ''))}, so it is not taken for the launch's worktree`;
  }
  if (state.unreadableReason) return `it cannot be read as a worktree of its own (${state.unreadableReason})`;
  if (state.nestedWorktrees.length) return `another worktree lies inside it (${redact(state.nestedWorktrees[0])})`;
  return null;
}

// git refuses even an empty modules directory. never force removal to get past that check.
async function pruneEmptyModules(folder) {
  try {
    if (!(await lstat(folder)).isDirectory()) throw new Refusal('the modules folder was replaced');
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (!entry.isDirectory()) throw new Refusal('the modules folder is not empty');
      await pruneEmptyModules(join(folder, entry.name));
    }
    await rmdir(folder);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

// inspect again after the decision was recorded. a lock needs two force flags, even on a clean checkout.
export async function removeWorktree(git, place, launchId, keys, platform = process.platform) {
  const state = await worktreeState(git, place, launchId, platform);
  const blocker = blockerOf(state, place);
  if (blocker || !place.made?.folder) throw new Refusal(blocker ?? 'the launch did not create this folder');
  if (!state.tree) {
    if (await exists(place.path)) throw new Refusal('the worktree registration is missing');
    return;
  }
  requireApproval([...state.things, ...state.stashes], keys);
  // git reads the checkout's own configuration. verify ownership again after opening it.
  const checkout = state.hasFolder ? await git.open(place.path) : null;
  const directory = checkout ? await gitDirectoryOf(checkout) : place.git_directory;
  // a forced removal skips git's own cleanliness check. detect writers during the final inventory too.
  const lock = join(directory, 'index.lock');
  if (await exists(lock)) throw new Refusal('the worktree index is locked');
  const beforeGit = await stampOf(directory);
  const before = await stampOf(place.path, state.markers);
  const current = await worktreeState(git, place, launchId, platform);
  if (!current.tree || blockerOf(current, place) ||
      current.hasFolder !== state.hasFolder || current.tip !== state.tip || current.tree.HEAD !== state.tree.HEAD ||
      current.tree.branch !== state.tree.branch) throw new Refusal('the worktree changed before removal');
  requireApproval([...current.things, ...current.stashes], keys);
  const forceCount = current.tree.locked ? 2 : current.isUnpopulated || hasFileLoss(current.things) ? 1 : 0;
  const failure = await ownershipFailure(place, directory, launchId, platform);
  if (failure) throw new Refusal(failure);
  if (checkout) await assertOwnedDirectory(place, platform);
  else {
    const file = await gitFileOf(directory);
    if (!file || !isSamePath(await realPath(file, platform), join(place.real, '.git'), platform) || await exists(place.path)) {
      throw new Refusal('the registration no longer matches the missing worktree');
    }
  }
  if (before !== await stampOf(place.path, current.markers) || beforeGit !== await stampOf(directory) || await exists(lock)) {
    throw new Refusal('the worktree changed during the final check');
  }
  if (checkout && !forceCount) await pruneEmptyModules(join(directory, 'modules'));
  try {
    await current.repository.git(['worktree', 'remove', ...Array(forceCount).fill('--force'), '--', place.path], { alsoOff: checkout?.overrides });
  } catch (error) {
    // distinguish a failed git removal from a refusal before the attempt.
    throw new Error(error.message, { cause: error });
  }
}

export async function removeDirectory(place, stateRoot, keys, platform = process.platform) {
  const path = pathFor(platform);
  if (place.type !== 'directory' || path.dirname(place.path) !== path.normalize(`${stateRoot}-work`)) throw new Refusal('the directory is outside the launch area');
  const { hasFolder, things } = await directoryLoss(place, { isRemoving: true });
  if (!hasFolder) return;
  requireApproval(things, keys);
  async function checkFolder(folder) {
    await assertOwnedDirectory(place, platform);
    const expected = path.join(place.real, path.relative(place.path, folder));
    if (!(await lstat(folder)).isDirectory() || !isSamePath(await realPath(folder, platform), expected, platform)) {
      throw new Refusal('a directory was redirected before removal');
    }
  }
  const unlinked = new Map();
  async function clear(folder, prefix) {
    await checkFolder(folder);
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.name.toLowerCase() === '.git') throw new Refusal('a nested checkout appeared during removal');
      const file = path.join(folder, entry.name);
      const name = prefix + entry.name;
      if (entry.isDirectory()) await clear(file, name + '/');
      else {
        await checkFolder(folder);
        // unlink changes the inode's ctime for its remaining names. reuse the original time only
        // for that inode with exactly the expected link count. each name still needs its own key.
        const info = await lstat(file);
        const inode = `${info.dev}:${info.ino}`;
        const prior = unlinked.get(inode);
        const ctime = prior?.remaining === info.nlink ? prior.ctime : info.ctimeMs;
        requireApproval([currentFileLoss(name, info, ctime)], keys);
        await unlink(file);
        if (info.nlink > 1) unlinked.set(inode, { ctime, remaining: info.nlink - 1 });
        else unlinked.delete(inode);
      }
    }
    await checkFolder(folder);
    await rmdir(folder);
  }
  await clear(place.path, '');
}
