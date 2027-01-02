// where a started session works: a git worktree or a private directory, and the mise trust of either.
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import { run } from './exec.mjs';
import { Refusal, redact, reportFailure } from './errors.mjs';
import { CHECKOUT_MS, FETCH_MS, GITLINK, gitFolders, indexEntries, worktrees } from './git.mjs';
import { isAbsolutePath, isSamePath, isWithin, pathFor, realPath } from './platform.mjs';
import { readOptional } from './store.mjs';

const BRANCH = /^(?![-/.])(?!.*(\.\.|\/\/|\/\.|\.lock(\/|$)|\/$|\.$))[A-Za-z0-9._/+-]{1,200}$/;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const HEX_ATTEMPTS = 32;
// a path that leads into a folder of this name leads into a git directory, this repository's or another's.
const GIT_FOLDER = /[\\/]\.git([\\/]|$)/i;
const SLUG_CHARACTERS = 30;

const briefOf = folder => `${folder}.brief.md`;
const keptAt = (place, reason) => new Refusal(`${reason}; everything is kept, so look at ${place.path}`);
export const gitDirectoryOf = async checkout => (await checkout.git(['rev-parse', '--absolute-git-dir'])).trim();

export async function exists(file) {
  try { await stat(file); return true; }
  catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

// the content of a file that says where a checkout is, or '' where there is none: no file, or the git directory
// itself. after any other failure a project folder could be left out, so it stops the call.
async function readPointer(file) {
  try { return await readFile(file, 'utf8'); }
  catch (error) {
    if (['ENOENT', 'EISDIR'].includes(error.code)) return '';
    throw error;
  }
}

// the checkouts behind a linked worktree, from the git directory that its `.git` file names: the main checkout,
// and the superproject when the repository is a submodule's. read from files alone, as no git is chosen yet.
async function checkoutsBehind(gitDirectory, platform) {
  const path = pathFor(platform);
  const common = gitDirectory.match(/^(.+)[\\/]worktrees[\\/][^\\/]+$/)?.[1];
  if (!common) return [];
  const found = [];
  if (path.basename(common) === '.git') found.push(path.dirname(common));
  else {
    for (const file of ['config.worktree', 'config']) {
      const content = await readPointer(path.join(common, file));
      const value = content.match(/^\s*worktree\s*=\s*"?(.*?)"?\s*$/m)?.[1];
      if (!value) continue;
      found.push(path.resolve(common, value));
      break;
    }
  }
  const superproject = common.match(/^(.+?)[\\/]\.git[\\/]modules[\\/]/)?.[1];
  if (superproject) found.push(superproject);
  return found;
}

// `directory` and the checkouts of its project. a checkout further up counts only inside the home directory:
// elsewhere, such as /opt/homebrew, it is a tool's own, whose programs must stay usable. a folder that holds the
// home directory is left out, or nothing in the home could run.
export async function projectFolders(directory, home, platform = process.platform) {
  if (!isAbsolutePath(directory, platform)) return [];
  const path = pathFor(platform);
  const realHome = await realPath(home, platform);
  const start = await realPath(directory, platform);
  const found = [start];
  let isOutside = false; // the project is complete.
  for (let current = start; ; current = path.dirname(current)) {
    const marker = path.join(current, '.git');
    if (await exists(marker) && (!isOutside || isWithin(realHome, current, platform))) {
      found.push(current);
      const content = await readPointer(marker);
      // a linked worktree names its git directory in the file that marks it.
      const linked = content.match(/^gitdir: (.+?)\s*$/m)?.[1];
      if (linked) {
        for (const checkout of await checkoutsBehind(path.resolve(current, linked), platform)) found.push(await realPath(checkout, platform));
      }
      isOutside = !/^gitdir: .*\.git[\\/]modules[\\/]/.test(content);
    }
    if (path.dirname(current) === current) break;
  }
  return found.filter(folder => !isWithin(folder, realHome, platform));
}

// the folders that a launch record names: its repository and where its session works. they are taken as they
// are, without the checkouts above them, and one that cannot be read is taken as written, so that no record
// can stop a call.
export async function recordFolders(records, home, platform = process.platform) {
  const path = pathFor(platform);
  const realHome = await realPath(home, platform);
  const named = records.flatMap(record => [record.repository, record.place?.path, record.place?.real]);
  const folders = await Promise.all(named.filter(folder => isAbsolutePath(folder, platform))
    .map(folder => realPath(folder, platform).catch(() => path.resolve(folder))));
  return folders.filter(folder => !isWithin(folder, realHome, platform));
}

export function checkPath(value, label, platform) {
  if (!isAbsolutePath(value, platform) || CONTROL_CHARACTERS.test(value)) throw new Refusal(`${label} must be an absolute path`);
}

async function checkBranchName(repository, name, label = 'branch') {
  if (!BRANCH.test(name) || (await repository.attempt(['check-ref-format', '--branch', name])).code !== 0) {
    throw new Refusal(`${label} is not an accepted branch name`);
  }
}

const hasRef = async (repository, ref) => (await repository.attempt(['show-ref', '--verify', '--quiet', ref])).code === 0;

// the git directory of the work tree that `at` stands in and the one that all its work trees share, or null
// outside a repository.
async function gitDirectories(at, platform) {
  const result = await at.attempt(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
  if (result.code !== 0) return null;
  const [own, common] = result.stdout.split(/\r?\n/);
  return { own: await realPath(own, platform), common: await realPath(common, platform) };
}

// the top of the work tree that `at` stands in, or null inside a git directory.
async function topOf(at) {
  const result = await at.attempt(['rev-parse', '--show-toplevel']);
  return result.code === 0 ? result.stdout.replace(/\r?\n$/, '') : null;
}

// the main checkout that the shared git directory names, or null. a submodule's says it in `core.worktree`, an
// ordinary one lies in the checkout, and one that `--separate-git-dir` put elsewhere names none.
async function namedCheckout(at, common, platform) {
  const path = pathFor(platform);
  for (const file of ['config.worktree', 'config']) {
    const result = await at.attempt(['config', '--file', path.join(common, file), '--get', 'core.worktree']);
    if (result.code === 0) return path.resolve(common, result.stdout.replace(/\r?\n$/, ''));
  }
  return path.basename(common) === '.git' ? path.dirname(common) : null;
}

// `candidate` opened as the main work tree of the repository that shares `common`, or null when git, asked from
// inside it, does not say that it is one.
async function provenCheckout(git, candidate, common, platform) {
  try {
    const root = await realPath(candidate, platform);
    const repository = await git.open(root);
    const directories = await gitDirectories(repository, platform);
    const top = directories && await topOf(repository);
    const isMain = top && isSamePath(directories.own, common, platform) && isSamePath(directories.common, common, platform)
      && isSamePath(await realPath(top, platform), root, platform);
    return isMain ? { ...repository, main: root, common } : null;
  } catch (error) {
    if (error instanceof Refusal) return null;
    throw error;
  }
}

// the repository of `directory`, opened at its main checkout. git's own list of work trees names the git
// directory of a submodule or of `--separate-git-dir` there, so the checkout is found and then proven.
export async function openRepository(git, directory, platform = process.platform) {
  const at = await git.open(directory);
  const directories = await gitDirectories(at, platform);
  if (!directories) throw new Refusal('the repository folder is not in a git repository');
  const [first] = await worktrees(at);
  if (!first || first.bare) throw new Refusal('a bare repository is not supported');
  const { own, common } = directories;
  const top = isSamePath(own, common, platform) ? await topOf(at) : null;
  const candidate = top ?? await namedCheckout(at, common, platform);
  const repository = candidate && await provenCheckout(git, candidate, common, platform);
  if (!repository) throw new Refusal('the main checkout of this repository cannot be proven, so no worktree is made there; name the main checkout as the repository');
  return repository;
}

// the repository that a record names. it was chosen, and allowed by the human, as the one at that path.
export async function reopenRepository(git, main, platform) {
  const repository = await openRepository(git, main, platform);
  if (!isSamePath(repository.main, main, platform)) throw new Refusal(`${main} no longer leads to the repository that was chosen, so nothing is done there`);
  return repository;
}

const isBranchCheckedOut = async (repository, branch) => (await worktrees(repository)).some(tree => tree.branch === `refs/heads/${branch}`);

// what must hold before a worktree is recorded.
export async function checkBranches(repository, spec) {
  await checkBranchName(repository, spec.branch);
  if (spec.base !== undefined) await checkBranchName(repository, spec.base, 'base');
  const hasBranch = await hasRef(repository, `refs/heads/${spec.branch}`);
  if (spec.type === 'new_branch') {
    if (hasBranch) throw new Refusal(`the branch ${spec.branch} already exists`);
    return;
  }
  if (!hasBranch) throw new Refusal(`there is no local branch ${spec.branch}; to work from a remote branch, start a new branch from it`);
  if (await isBranchCheckedOut(repository, spec.branch)) {
    throw new Refusal(`a worktree already uses the branch ${spec.branch}`);
  }
}

// the worktree's folder, chosen but not created. `outside` says that the human must allow it.
export async function planWorktree(spec, { repository, host, codexHome, stateRoot, platform }) {
  const path = pathFor(platform);
  const flat = spec.branch.replace(/\//g, '-');
  if (flat.startsWith('-') || flat.includes('..')) throw new Refusal('the branch name does not make a safe folder name');
  const codexPlaces = path.join(codexHome, 'worktrees');
  let target;
  let root = null;
  if (spec.worktree_path !== undefined) target = path.resolve(spec.worktree_path);
  else if (spec.worktree_parent !== undefined) target = path.join(path.resolve(spec.worktree_parent), flat);
  else if (host === 'claude') target = path.join(repository.main, '.claude', 'worktrees', flat);
  else {
    for (let attempt = 0; !root; attempt++) {
      if (attempt === HEX_ATTEMPTS) throw new Refusal('no free Codex worktree folder');
      const candidate = path.join(codexPlaces, randomBytes(2).toString('hex'));
      if (!await exists(candidate)) root = candidate;
    }
    target = path.join(root, path.basename(repository.main));
  }
  const real = await realPath(target, platform);
  const state = await realPath(stateRoot, platform);
  if (isWithin(real, state, platform) || isWithin(state, real, platform)) throw new Refusal('a worktree cannot hold, or lie in, the directory of the launch records');
  if (isWithin(repository.common, real, platform) || GIT_FOLDER.test(real)) throw new Refusal('a worktree cannot lie inside a git directory');
  const brief = briefOf(target);
  if (await exists(target)) throw new Refusal(`the worktree folder ${target} already exists`);
  if (await exists(brief)) throw new Refusal(`${brief} already exists`);
  const isOutside = !isWithin(repository.main, real, platform) && !isWithin(await realPath(codexPlaces, platform), real, platform);
  return {
    type: 'worktree', main: repository.main, path: target, real, brief, root, outside: isOutside,
    branch: spec.branch, new_branch: spec.type === 'new_branch', base: null, base_commit: null,
  };
}

export async function resolveStart(repository, place, base) {
  if ((await repository.attempt(['remote', 'get-url', 'origin'])).code !== 0) throw new Refusal('the repository has no origin remote to start from');
  await repository.git(['fetch', '--quiet', '--no-recurse-submodules', 'origin'], { timeout: FETCH_MS });
  let from = `refs/heads/${place.branch}`;
  if (place.new_branch) {
    from = base ?? (await repository.attempt(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).stdout.trim();
    if (!from) throw new Refusal('the default branch of origin is unknown; name a base');
  }
  const commit = (await repository.git(['rev-parse', '--verify', '--end-of-options', `${from}^{commit}`])).trim();
  await checkFilters(repository, commit);
  return { ...place, base: place.new_branch ? from : null, base_commit: commit };
}

// a checkout that needs a filter would have to run its program, so it is refused.
async function checkFilters(repository, commit) {
  if (!repository.required.size) return;
  const files = await repository.git(['ls-tree', '-r', '-z', '--name-only', commit]);
  const fields = (await repository.git(['check-attr', `--source=${commit}`, '-z', '--stdin', 'filter'], { input: files })).split('\0');
  for (let index = 2; index < fields.length; index += 3) {
    if (repository.required.has(fields[index])) {
      throw new Refusal(`the repository needs the ${fields[index]} filter for its files, and these tools run no filter`);
    }
  }
}

export async function registrations(repository, place, platform, { includeNested = true } = {}) {
  const real = await realPath(place.path, platform);
  const nestedWorktrees = [];
  let tree = null;
  for (const entry of await worktrees(repository)) {
    const path = await realPath(entry.path, platform);
    if (isSamePath(path, real, platform)) {
      tree = entry;
      if (!includeNested) break;
    } else if (isWithin(real, path, platform)) nestedWorktrees.push(entry.path);
  }
  return { tree, nestedWorktrees };
}

// how git has the worktree at `place` registered, or null when it does not.
export const registration = async (repository, place, platform) =>
  (await registrations(repository, place, platform, { includeNested: false })).tree;

// the file in the git folder of a launch's worktree that names the launch. git keeps that folder through a move,
// and gives its name to a later worktree once it is removed, which then has no such file.
export const LAUNCH_MARK = 'rex-sessions-launch';

// git can reuse a directory for a new worktree at the same path and on the same branch.
export async function ownershipFailure(place, directory, launchId, platform) {
  if (!place.made?.folder || !directory || !place.git_directory || !isSamePath(pathFor(platform).normalize(directory), pathFor(platform).normalize(place.git_directory), platform)) {
    return 'the git directory does not match the launch record';
  }
  const file = pathFor(platform).join(directory, LAUNCH_MARK);
  let mark;
  try {
    if ((await lstat(file)).isFile()) mark = await readOptional(file);
  } catch (error) {
    if (error.code !== 'ENOENT') return 'the launch mark cannot be read';
  }
  if (!launchId || mark !== `${launchId}\n`) return 'the launch mark is missing or belongs to another launch';
  return null;
}

// a renamed branch takes its reflog with it, even when another branch takes its old name and tip.
const branchMark = launchId => `rex-sessions ${launchId}`;

export async function ownsBranch(repository, place, launchId) {
  if (!place.new_branch || !place.made?.branch || !place.base_commit || !launchId) return false;
  const log = await repository.git(['reflog', 'show', '--format=%H%x00%gs', `refs/heads/${place.branch}`]);
  return !log.includes('\0Branch: copied ') && log.trimEnd().split('\n').at(-1) === `${place.base_commit}\0${branchMark(launchId)}`;
}

const missingFolderWarning = place => `git still lists the missing folder in ${place.main}. Keep the registration until the human has checked its Git directory and saved any staged work and detached commits. git worktree list --porcelain does not show staged files`;

export async function ownedCheckout(git, place, launchId, platform, tree) {
  if (!tree) throw keptAt(place, 'the worktree registration is missing');
  if (!await exists(place.path)) {
    throw keptAt(place, missingFolderWarning(place));
  }
  if (!place.real || !isSamePath(await realPath(place.path, platform), place.real, platform)) {
    throw keptAt(place, 'the worktree folder no longer leads where it did when it was chosen');
  }
  if (tree.branch !== `refs/heads/${place.branch}`) throw keptAt(place, 'the worktree is not on the launch\'s branch');
  const checkout = await git.open(place.path);
  const failure = await ownershipFailure(place, await gitDirectoryOf(checkout), launchId, platform);
  if (failure) throw keptAt(place, failure);
  if (!await ownsDirectory(place, platform)) throw keptAt(place, 'the worktree directory was replaced');
  if (place.new_branch && !await ownsBranch(checkout, place, launchId)) throw keptAt(place, 'the branch creation cannot be verified');
  return checkout;
}

// false when something is at the path already: only what this call made is the launch's.
const makeFolder = async (folder, options) => {
  try { await mkdir(folder, options); }
  catch (error) {
    if (error.code === 'EEXIST') return false;
    throw error;
  }
  return true;
};

// whether a worktree's checkout never ran: its folder holds nothing but the file that marks it, and it has no
// index yet. a folder whose files were all deleted has one, and what is staged there is kept.
export async function isUnpopulated(git, folder, platform) {
  if (!(await readdir(folder)).every(name => name === '.git')) return false;
  return !await exists(pathFor(platform).join(await gitDirectoryOf(await git.open(folder)), 'index'));
}

const isEmptyFolder = async file => {
  try { return (await lstat(file)).isDirectory() && (await readdir(file)).length === 0; }
  catch { return false; }
};

// git drops the fixed settings in a submodule and runs what the submodule's own configuration names, so `status`
// does not look into one. the launch initializes none, so any sign of one is a change, as is a staged one.
async function isChanged(checkout, folder, untracked, platform) {
  const path = pathFor(platform);
  if (await checkout.git(['status', '--porcelain', '-z', '--ignore-submodules=all', ...untracked])) return true;
  if (await checkout.git(['diff-index', '--cached', '--name-only', '-z', '--ignore-submodules=none', 'HEAD', '--'])) return true;
  for (const entry of await indexEntries(checkout)) {
    if (/^[a-z]$/.test(entry.tag)) return true;
    const file = path.join(folder, entry.path);
    if (entry.tag === 'S' && await lstat(file).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    })) return true;
    if (entry.mode === GITLINK && !await isEmptyFolder(file)) return true;
  }
  const modules = path.join(await gitDirectoryOf(checkout), 'modules');
  return await exists(modules) && (await readdir(modules)).length > 0;
}

export const tipOf = async (repository, branch) => (await repository.attempt(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])).stdout.trim();

// checks the files out into an index of this launch's own, and renames it into place last. a worktree
// therefore has an index only once its checkout is complete, and this never creates its index.lock.
async function checkOut(checkout, place, launchId, platform) {
  const path = pathFor(platform);
  const directory = await gitDirectoryOf(checkout);
  const lock = path.join(directory, 'index.lock');
  if (await exists(lock)) throw keptAt(place, `${lock} is not of this launch's making`);
  const index = path.join(directory, 'index');
  if (await exists(index)) {
    if (await isChanged(checkout, place.path, ['--untracked-files=no'], platform)) throw keptAt(place, 'the worktree was changed before a session used it');
    return;
  }
  const own = path.join(directory, `rex-sessions-${launchId}.index`);
  // only this launch writes these names, and its drive lock is held, so what is there is a stopped server's.
  await rm(`${own}.lock`, { force: true });
  await rm(own, { force: true });
  await checkout.git(['read-tree', '--reset', '-u', 'HEAD'], { indexFile: own, timeout: CHECKOUT_MS });
  await rename(own, index);
}

// creates the worktree, or finishes one that a stopped server left half made. `keep` writes into the record what
// the launch has just made, with what is now known of its place: only what is written there is used again or
// removed. a server that stopped between the two leaves something that no record claims, which is then kept.
export async function ensureWorktree(git, place, launchId, keep, platform = process.platform) {
  const path = pathFor(platform);
  const repository = await reopenRepository(git, place.main, platform);
  const leftover = reason => keptAt(place, reason);
  const made = { ...place.made };
  const note = async what => {
    await keep(what);
    made[what] = true;
  };
  const stays = async () => {
    if (!isSamePath(await realPath(place.path, platform), place.real, platform)) throw leftover('the worktree folder no longer leads where it did when it was chosen');
  };
  if (!made.folder && await exists(place.path)) throw leftover('the worktree folder holds something this launch did not make');
  let tree = await registration(repository, place, platform);
  let checkout;
  if (!tree) {
    if (place.git_directory) throw leftover('the worktree registration is missing');
    const tip = await tipOf(repository, place.branch);
    if (place.new_branch && tip && !made.branch) throw leftover(`the branch ${place.branch} exists and this launch has no record of making it`);
    if (made.branch && (!tip || !await ownsBranch(repository, place, launchId))) throw leftover('the branch creation cannot be verified');
    if (place.new_branch && tip && tip !== place.base_commit) throw leftover(`the branch ${place.branch} is not where this launch created it`);
    await stays();
    if (place.root) {
      await mkdir(path.dirname(place.root), { recursive: true });
      if (await makeFolder(place.root)) {
        const rootIdentity = await directoryIdentity(place.root);
        if (!rootIdentity) throw leftover('the parent folder identity cannot be verified');
        await keep('root', { root_identity: rootIdentity });
      }
    }
    if (place.new_branch && !tip) {
      // the empty old value makes git create the branch only if there is none.
      await repository.git(['update-ref', '--create-reflog', '-m', branchMark(launchId), `refs/heads/${place.branch}`, place.base_commit, '']);
      await note('branch');
    }
    await mkdir(path.dirname(place.path), { recursive: true });
    let identity;
    if (await makeFolder(place.path)) {
      identity = await directoryIdentity(place.path);
      if (!identity) throw leftover('the worktree identity cannot be verified');
      await keep('folder', identity);
    } else if (!await ownsDirectory(place, platform) || !await isEmptyFolder(place.path)) {
      throw leftover('the worktree folder holds something this launch did not make');
    }
    // resolved again directly before it is used: a link put there since must not move it from where the human
    // or the rules allowed it.
    await stays();
    await repository.git(['worktree', 'add', '--quiet', '--no-checkout', '--', place.path, place.branch]);
    tree = await registration(repository, place, platform);
    if (tree?.branch !== `refs/heads/${place.branch}`) throw leftover('the worktree is not on the launch\'s branch');
    checkout = await git.open(place.path);
    const directory = await gitDirectoryOf(checkout);
    if (!await ownsDirectory({ ...place, ...identity, made: { folder: true } }, platform)) throw leftover('the worktree directory was replaced');
    await writeFile(path.join(directory, LAUNCH_MARK), `${launchId}\n`, { flag: 'wx' });
    await keep('folder', { git_directory: directory });
  } else {
    checkout = await ownedCheckout(git, place, launchId, platform, tree);
  }
  if (place.new_branch && tree.HEAD !== place.base_commit) throw leftover(`the branch ${place.branch} is not where this launch created it`);
  await checkOut(checkout, place, launchId, platform);
}

// a failed launch can stop between removal and saving the next stage. a moved checkout is never gone.
async function isAlreadyRemoved(place, repository, launchId) {
  if (!place.removing || await exists(place.path)) return false;
  if (place.type === 'directory') return true;
  if (!place.git_directory || await exists(place.git_directory)) return false;
  if (await isBranchCheckedOut(repository, place.branch)) return false;
  const tip = await tipOf(repository, place.branch);
  return !tip || (tip === place.base_commit && (!place.new_branch || await ownsBranch(repository, place, launchId)));
}

// an ignored file counts because `git worktree remove` would delete it without a word.
export async function reasonToKeep(git, place, launchId, platform = process.platform) {
  if (place.type === 'directory') {
    if (await isAlreadyRemoved(place) || (await ownsDirectory(place, platform) && await isEmptyFolder(place.path))) return null;
    return 'it is not empty or its identity is unverified';
  }
  const repository = await reopenRepository(git, place.main, platform);
  const tree = await registration(repository, place, platform);
  if (!tree) return await isAlreadyRemoved(place, repository, launchId) ? null : 'the worktree registration is missing';
  if (!await exists(place.path)) return missingFolderWarning(place);
  const changed = 'something in it was added, changed or committed, ignored files included';
  if (tree.HEAD !== place.base_commit) return changed;
  const checkout = await ownedCheckout(git, place, launchId, platform, tree);
  return await isChanged(checkout, place.path, ['--untracked-files=all', '--ignored'], platform) ? changed : null;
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

export async function deleteBranch(git, place, tip, launchId, platform = process.platform) {
  if (!tip || !place.made?.branch || !place.new_branch) return false;
  const repository = await reopenRepository(git, place.main, platform);
  const ref = `refs/heads/${place.branch}`;
  if (await isBranchCheckedOut(repository, place.branch) || await isHeld(repository, place.branch)) return false;
  if (!await ownsBranch(repository, place, launchId)) return false;
  if ((await repository.attempt(['symbolic-ref', '-q', ref])).code !== 1) return false;
  if ((await repository.attempt(['update-ref', '--no-deref', '-d', ref, tip])).code !== 0) return false;
  await repository.attempt(['config', '--remove-section', `branch.${place.branch}`]);
  return true;
}

export async function removeBrief(place, launchId) {
  if (!place.made?.brief || !launchId || !await exists(place.brief)) return;
  if (place.brief !== briefOf(place.path) || !place.real || !isSamePath(await realPath(place.brief), briefOf(place.real))) return;
  if ((await lstat(place.brief)).isFile() && await readOptional(place.brief) === briefText(place, launchId)) await unlink(place.brief);
}

async function ownsRoot(place) {
  const path = pathFor(process.platform);
  if (!place.made?.root || !place.root || !place.real || path.dirname(place.path) !== place.root) return false;
  return matchesDirectoryIdentity({ ...place.root_identity, path: place.root, real: path.dirname(place.real) });
}

export async function holdsOnlyWorkspace(place) {
  if (!await ownsRoot(place)) return false;
  const names = await readdir(place.root);
  return names.length === 1 && names[0] === pathFor(process.platform).basename(place.path);
}

export async function removeRoot(place) {
  if (!await ownsRoot(place)) return;
  try { await rmdir(place.root); }
  catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) reportFailure('a launch folder cannot be removed');
  }
}

// removes what an unchanged launch made, as its record says. never forces, and never touches anything else.
export async function removePlace(git, place, launchId, platform = process.platform) {
  const made = place.made ?? {};
  if (place.type === 'directory') {
    if (made.folder && !await isAlreadyRemoved(place)) {
      await assertOwnedDirectory(place, platform);
      await rmdir(place.path);
    }
  } else {
    const repository = await reopenRepository(git, place.main, platform);
    if (!made.folder) return;
    const tree = await registration(repository, place, platform);
    if (tree || !await isAlreadyRemoved(place, repository, launchId)) {
      const checkout = await ownedCheckout(git, place, launchId, platform, tree);
      // git runs status during removal, including the worktree's own configuration.
      await repository.git(['worktree', 'remove', '--', place.path], { alsoOff: checkout.overrides });
    }
    // deletes the branch only while it is still where the launch created it.
    if (made.branch && place.new_branch && await tipOf(repository, place.branch) === place.base_commit) {
      if (!await deleteBranch(git, place, place.base_commit, launchId, platform)) {
        throw keptAt(place, 'the branch is in use or its creation cannot be verified');
      }
    }
  }
  await removeBrief(place, launchId);
  await removeRoot(place);
}

const isOurBrief = async (file, launchId) => (await readOptional(file))?.includes(`\nLaunch: ${launchId}\n`) ?? false;

// the mise rules recognise a started session's worktree by the `Worktree:` line of a brief beside it.
export const briefText = (place, launchId) => `# Started session\n\nThis folder belongs to a session that the rex-sessions tools started. Its task is not in this file.\n\nWorktree: ${place.path}\nLaunch: ${launchId}\n`;

export async function writeBrief(place, launchId, keep) {
  const content = briefText(place, launchId);
  try { await writeFile(place.brief, content, { flag: 'wx' }); }
  catch (error) {
    if (error.code !== 'EEXIST' || !await isOurBrief(place.brief, launchId)) throw new Refusal(`${place.brief} exists and belongs to something else`);
  }
  await keep('brief');
}

export const placeFields = place => ({
  worktree: place?.type === 'worktree' ? place.path : undefined,
  branch: place?.branch,
  directory: place?.type === 'directory' ? place.path : undefined,
});

export function planDirectory(name, { stateRoot, platform }) {
  const path = pathFor(platform);
  const slug = name.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, SLUG_CHARACTERS) || 'session';
  // beside the state directory: outside every checkout, and nothing cleans it automatically.
  const target = path.join(`${stateRoot}-work`, `${slug}-${randomBytes(3).toString('hex')}`);
  return { type: 'directory', path: target, brief: briefOf(target), root: null, outside: false };
}

async function directoryIdentity(folder) {
  const info = await lstat(folder, { bigint: true });
  if (!info.isDirectory() || !info.ino) return null;
  return { device: String(info.dev), inode: String(info.ino) };
}

export async function ownsDirectory(place, platform = process.platform) {
  return Boolean(place.made?.folder) && await matchesDirectoryIdentity(place, platform);
}

export async function matchesDirectoryIdentity(place, platform = process.platform) {
  if (!place.device || !place.inode) return false;
  try {
    const identity = await directoryIdentity(place.path);
    return identity?.device === place.device && identity.inode === place.inode
      && isSamePath(await realPath(place.path, platform), place.real, platform);
  } catch { return false; }
}

export async function assertOwnedDirectory(place, platform = process.platform) {
  if (!await ownsDirectory(place, platform)) throw keptAt(place, 'the directory identity cannot be verified');
}

export async function ensureDirectory(git, place, keep, platform = process.platform) {
  if (place.made?.folder || place.inode || place.device) {
    return assertOwnedDirectory(place, platform);
  }
  const parent = pathFor(platform).dirname(place.path);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const at = await git.open(parent);
  if ((await at.attempt(['rev-parse', '--git-dir'])).code === 0) throw new Refusal(`${parent} lies in a git checkout, so no private directory is made there`);
  if (!await makeFolder(place.path, { mode: 0o700 })) throw new Refusal(`${place.path} exists and this launch has no record of making it`);
  const identity = await directoryIdentity(place.path);
  if (!identity) throw keptAt(place, 'the directory identity cannot be verified');
  await keep('folder', { ...identity, real: await realPath(place.path, platform) });
}

// the folders that mise reports as untrusted for `directory`, or null when the check could not run.
export async function untrustedByMise(executable, directory, { env, home }) {
  const result = await run(executable, ['-C', directory, 'trust', '--show'], { env, cwd: home });
  if (result.code !== 0) return null;
  return result.stdout.split('\n').map(line => line.match(/^(.*): untrusted\s*$/)?.[1]).filter(Boolean).map(redact);
}
