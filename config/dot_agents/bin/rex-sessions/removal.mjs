// removes what a launch made, one thing at a time, and only as its record says. never a remote branch, and no
// hook or configured program runs.
import { lstat, rm, rmdir } from 'node:fs/promises';
import { Refusal } from './errors.mjs';
import { worktrees } from './git.mjs';
import { pathFor, realPath, samePath } from './platform.mjs';
import { exists, isOurBrief, openRepository } from './workspace.mjs';

// `force` is 0 without the human's choice to lose what was named, 1 with it, and 2 for a locked worktree.
export async function removeWorktree(git, place, force, platform) {
  const repository = await openRepository(git, place.main, platform);
  const real = await realPath(place.path, platform);
  // resolved again directly before it is removed: a link put there since must not lead the removal elsewhere.
  if (!samePath(real, place.real, platform)) throw new Refusal('the worktree folder no longer leads where it did');
  let isRegistered = false;
  for (const tree of await worktrees(repository)) isRegistered ||= samePath(await realPath(tree.path, platform), real, platform);
  if (isRegistered) await repository.git(['worktree', 'remove', ...Array(force).fill('--force'), '--', place.path]);
  // a folder that git does not know is removed only when it is empty.
  else if (await exists(place.path)) await rmdir(place.path);
}

// deletes the branch only while it is at `tip` and no worktree has it checked out. false when it was left.
export async function deleteBranch(git, place, tip, platform) {
  const repository = await openRepository(git, place.main, platform);
  const ref = `refs/heads/${place.branch}`;
  if ((await worktrees(repository)).some(tree => tree.branch === ref)) return false;
  if ((await repository.attempt(['update-ref', '-d', ref, tip])).code !== 0) return false;
  await repository.attempt(['config', '--remove-section', `branch.${place.branch}`]);
  return true;
}

export async function removeBrief(place, launchId) {
  if (await isOurBrief(place.brief, launchId)) await rm(place.brief, { force: true });
}

// the parent folder that the launch made, only when nothing else is in it.
export async function removeRoot(place) {
  await rmdir(place.root).catch(() => {});
}

// the private directory of a launch, only as a plain folder of the tool's own work folder. links in it are
// removed, not followed.
export async function removeDirectory(place, stateRoot, platform) {
  const path = pathFor(platform);
  const work = `${stateRoot}-work`;
  const expected = path.join(await realPath(work, platform), path.basename(place.path));
  const isOwn = path.dirname(place.path) === work && (await lstat(place.path)).isDirectory() &&
    samePath(await realPath(place.path, platform), expected, platform);
  if (!isOwn) throw new Refusal('the directory no longer leads where it did');
  await rm(place.path, { recursive: true, maxRetries: 3 });
}

