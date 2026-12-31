// removes what a launch made, one thing at a time, and only as its record says. never a remote branch, and no
// hook or configured program runs.
import { lstat, readdir, rmdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Refusal, reportFailure } from './errors.mjs';
import { gitFolders, worktrees } from './git.mjs';
import { currentFileLoss, directoryLoss, worktreeState } from './loss.mjs';
import { pathFor, realPath, isSamePath } from './platform.mjs';
import { readOptional } from './store.mjs';
import { assertOwnedDirectory, exists, gitDirectoryOf, isOurBrief, ownershipFailure, ownsBranch, reopenRepository } from './workspace.mjs';

export const REDIRECTED = 'the worktree folder no longer leads where it did';

function requireApproval(things, keys) {
  if (things.some(thing => !keys.has(thing.key))) throw new Refusal('the losses changed before removal');
}

// inspect again after the decision was recorded. a lock needs two force flags, even on a clean checkout.
export async function removeWorktree(git, place, launchId, keys, platform = process.platform) {
  const state = await worktreeState(git, place, launchId, platform);
  if (state.isRedirected) throw new Refusal(REDIRECTED);
  if (state.unreadableReason) throw new Refusal(state.unreadableReason);
  if (state.movedTo || state.nestedWorktrees.length || !place.made?.folder) throw new Refusal('the worktree cannot be removed safely');
  if (!state.tree) {
    if (await exists(place.path)) throw new Refusal('the worktree registration is missing');
    return;
  }
  requireApproval([...state.things, ...state.stashes], keys);
  const isLocked = Boolean(state.tree.locked);
  const hasLoss = state.things.some(entry => ['file', 'submodule'].includes(entry.kind));
  const forceCount = isLocked ? 2 : state.isUnpopulated || hasLoss ? 1 : 0;
  // git reads the checkout's own configuration. verify ownership again after opening it.
  const checkout = state.hasFolder ? await git.open(place.path) : null;
  const directory = checkout ? await gitDirectoryOf(checkout) : place.git_directory;
  const failure = await ownershipFailure(place, directory, launchId, platform);
  if (failure) throw new Refusal(failure);
  if (checkout) await assertOwnedDirectory(place, platform);
  else {
    const file = (await readOptional(join(directory, 'gitdir')))?.trim();
    if (!file || !isSamePath(await realPath(file, platform), join(place.real, '.git'), platform) || await exists(place.path)) {
      throw new Refusal('the registration no longer matches the missing worktree');
    }
  }
  try {
    await state.repository.git(['worktree', 'remove', ...Array(forceCount).fill('--force'), '--', place.path], { alsoOff: checkout?.overrides });
  } catch (error) {
    // distinguish a failed git removal from a refusal before the attempt.
    throw new Error(error.message, { cause: error });
  }
}

// what a rebase or a bisect that is under way writes down of the branch that it comes back to.
const HELD_IN = ['rebase-merge/head-name', 'rebase-merge/update-refs', 'rebase-apply/head-name', 'BISECT_START'];

// such a checkout is detached, so that the list of worktrees does not name its branch.
async function isHeld(repository, branch) {
  const { common, linked } = await gitFolders(repository);
  for (const directory of [common, ...linked]) {
    for (const file of HELD_IN) {
      const lines = (await readOptional(join(directory, file)) ?? '').split('\n').map(line => line.trim());
      // a bisect writes the short name, a rebase the full one.
      if (lines.includes(`refs/heads/${branch}`) || (file === 'BISECT_START' && lines.includes(branch))) return true;
    }
  }
  return false;
}

// deletes the branch only while it is at `tip` and no checkout uses it. false when it was left.
export async function deleteBranch(git, place, tip, launchId, platform = process.platform) {
  if (!tip || !place.made?.branch || !place.new_branch) return false;
  const repository = await reopenRepository(git, place.main, platform);
  const ref = `refs/heads/${place.branch}`;
  if ((await worktrees(repository)).some(tree => tree.branch === ref) || await isHeld(repository, place.branch)) return false;
  if (!await ownsBranch(repository, place, launchId)) return false;
  if ((await repository.attempt(['update-ref', '-d', ref, tip])).code !== 0) return false;
  await repository.attempt(['config', '--remove-section', `branch.${place.branch}`]);
  return true;
}

export async function removeBrief(place, launchId) {
  if (!place.made?.brief || !launchId || !await exists(place.brief)) return;
  if ((await lstat(place.brief)).isFile() && await isOurBrief(place.brief, launchId)) await unlink(place.brief);
}

export async function removeRoot(place) {
  if (!place.made?.root || !place.root || pathFor(process.platform).dirname(place.path) !== place.root) return;
  try { await rmdir(place.root); }
  catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) reportFailure('a launch folder cannot be removed');
  }
}

// unlink only the files checked above. rmdir leaves a folder when a new file appears.
export async function removeDirectory(place, stateRoot, keys, platform = process.platform) {
  const path = pathFor(platform);
  if (place.type !== 'directory' || path.dirname(place.path) !== `${stateRoot}-work`) throw new Refusal('the directory is outside the launch area');
  const { hasFolder, things } = await directoryLoss(place);
  if (!hasFolder) return;
  requireApproval(things, keys);
  async function checkFolder(folder) {
    await assertOwnedDirectory(place, platform);
    const expected = path.join(place.real, path.relative(place.path, folder));
    if (!(await lstat(folder)).isDirectory() || !isSamePath(await realPath(folder, platform), expected, platform)) {
      throw new Refusal('a directory was redirected before removal');
    }
  }
  async function clear(folder, prefix) {
    await checkFolder(folder);
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      const name = prefix + entry.name;
      if (entry.isDirectory()) await clear(file, name + '/');
      else {
        await checkFolder(folder);
        requireApproval([await currentFileLoss(file, name)], keys);
        await unlink(file);
      }
    }
    await checkFolder(folder);
    await rmdir(folder);
  }
  await clear(place.path, '');
}
