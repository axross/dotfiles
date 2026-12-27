// removes what a launch made, one thing at a time, and only as its record says. never a remote branch, and no
// hook or configured program runs.
import { lstat, readFile, readdir, rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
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

// what a rebase or a bisect that is under way writes down of the branch that it comes back to.
const HELD_IN = ['rebase-merge/head-name', 'rebase-merge/update-refs', 'rebase-apply/head-name', 'BISECT_START'];

// such a checkout is detached, so that the list of worktrees does not name its branch.
async function isHeld(repository, branch) {
  const common = (await repository.git(['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
  const linked = await readdir(join(common, 'worktrees')).catch(() => []);
  for (const directory of [common, ...linked.map(name => join(common, 'worktrees', name))]) {
    for (const file of HELD_IN) {
      const lines = (await readFile(join(directory, file), 'utf8').catch(() => '')).split('\n').map(line => line.trim());
      // a bisect writes the short name, a rebase the full one.
      if (lines.includes(`refs/heads/${branch}`) || (file === 'BISECT_START' && lines.includes(branch))) return true;
    }
  }
  return false;
}

// deletes the branch only while it is at `tip` and no checkout uses it. false when it was left.
export async function deleteBranch(git, place, tip, platform) {
  const repository = await openRepository(git, place.main, platform);
  const ref = `refs/heads/${place.branch}`;
  if ((await worktrees(repository)).some(tree => tree.branch === ref) || await isHeld(repository, place.branch)) return false;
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
  // what is in it goes first: a folder that a program is in stays, empty, when the rest is gone.
  for (const name of await readdir(place.path)) await rm(join(place.path, name), { recursive: true, maxRetries: 3 });
  await rmdir(place.path);
}

