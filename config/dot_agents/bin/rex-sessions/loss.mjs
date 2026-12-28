// what removing a launch's worktree, branch or directory would lose, read from git and the files. nothing here
// removes anything; `isTipQualified` fetches from origin. each thing has a key, so that a later look can tell
// whether there is more to lose.
import { lstat, readdir } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { Refusal } from './errors.mjs';
import { FETCH_MS, gitFolders, worktrees } from './git.mjs';
import { isWithin, pathFor, realPath, isSamePath } from './platform.mjs';
import { digest, readOptional } from './store.mjs';
import { exists, isUnpopulated, registration, reopenRepository } from './workspace.mjs';

const OPERATIONS = [
  ['rebase-merge', 'a rebase in progress'], ['rebase-apply', 'a rebase or am in progress'], ['MERGE_HEAD', 'a merge in progress'],
  ['CHERRY_PICK_HEAD', 'a cherry-pick in progress'], ['REVERT_HEAD', 'a revert in progress'], ['sequencer', 'a sequence of commits in progress'],
  ['BISECT_LOG', 'a bisect in progress'],
];
const NAMED_COMMITS = 20;
const GITLINK = '160000';
// the listings of a large repository are far longer than what other commands print.
const LISTING_BYTES = 256 * 1024 * 1024;

const thing = (kind, key, name) => ({ kind, key: `${kind}:${key}`, name });

// size and time of a file, or of everything below a folder. links are not followed.
async function stampOf(path) {
  let info;
  try { info = await lstat(path); }
  catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return 'gone';
    throw error;
  }
  if (!info.isDirectory()) return `${info.size}:${info.mtimeMs}`;
  return digest((await walk(path)).map(entry => [entry.name, entry.stamp]));
}

// every file and link below `folder`, without following a link.
export async function walk(folder, prefix = '') {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...await walk(path, name));
    else {
      const info = await lstat(path);
      found.push({ name, stamp: `${info.size}:${info.mtimeMs}` });
    }
  }
  return found;
}

export async function directoryLoss(place) {
  if (!await exists(place.path)) return { hasFolder: false, things: [] };
  return { hasFolder: true, things: (await walk(place.path)).map(entry => thing('file', `${entry.name}:${entry.stamp}`, entry.name)) };
}

// the entries of `git status --porcelain -z`; a rename or a copy is followed by the path it came from.
function statusEntries(output) {
  const fields = output.split('\0');
  const entries = [];
  for (let index = 0; index < fields.length; index++) {
    if (!fields[index]) continue;
    const code = fields[index].slice(0, 2);
    entries.push({ code, path: fields[index].slice(3) });
    if (/[RC]/.test(code)) index++;
  }
  return entries;
}

const records = output => output.split('\0').filter(Boolean);

// what git holds, with the tag that says whether it was told not to look at a file.
async function held(checkout) {
  return records(await checkout.git(['ls-files', '-v', '-s', '-z'], { maxBytes: LISTING_BYTES })).map(entry => {
    const tab = entry.indexOf('\t');
    const [tag, mode, sha] = entry.slice(0, tab).split(' ');
    return { tag, mode, sha, path: entry.slice(tab + 1) };
  });
}

// gitlinks that are staged and not committed. both sides come from git's own data, not from the submodule.
async function stagedLinks(checkout) {
  const fields = records(await checkout.git(['diff-index', '--cached', '--raw', '--no-renames', '--ignore-submodules=none', '-z', 'HEAD', '--'], { maxBytes: LISTING_BYTES }));
  const found = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    const [before, after, , sha] = fields[index].slice(1).split(' ');
    if (before === GITLINK || after === GITLINK) found.push({ sha, path: fields[index + 1] });
  }
  return found;
}

// what differs from what git holds in one checkout, and its gitlinks. git is kept out of the submodules, where
// their own configuration would count without these tools' settings; `submodulesOf` looks into each.
async function changesOf(checkout, root) {
  const entries = await held(checkout);
  const files = [];
  const changes = statusEntries(await checkout.git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all'], { maxBytes: LISTING_BYTES }));
  for (const { code, path } of changes) files.push(thing('file', `${code}:${path}:${await stampOf(join(root, path))}`, path));
  for (const { sha, path } of await stagedLinks(checkout)) files.push(thing('file', `staged:${path}:${sha}`, path));
  // files that git was told not to look at.
  for (const { tag, mode, sha, path } of entries) {
    if (!/^[a-zS]$/.test(tag) || mode === GITLINK || await stampOf(join(root, path)) === 'gone') continue;
    const now = (await checkout.git(['hash-object', '--', path])).trim();
    if (sha !== now) files.push(thing('file', `${path}:${now}`, path));
  }
  return { files, links: entries.filter(entry => entry.mode === GITLINK) };
}

// the repository that `folder` is the root of. from a `.git` that is gone or that it cannot use, git goes on to
// the repository around the folder, which must not be read in its place.
async function openRoot(git, folder, platform) {
  const checkout = await git.open(folder);
  const top = (await checkout.git(['rev-parse', '--show-toplevel'])).trim();
  if (!isSamePath(await realPath(top, platform), await realPath(folder, platform), platform)) throw new Refusal('it is not a repository of its own');
  return checkout;
}

// files that lie where a submodule belongs while none is checked out there. git shows none of them.
async function strays(folder, path) {
  let info;
  try { info = await lstat(folder); }
  catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  }
  if (!info.isDirectory()) return [thing('file', `${path}:${await stampOf(folder)}`, path)];
  return (await walk(folder)).map(entry => thing('file', `${path}/${entry.name}:${entry.stamp}`, `${path}/${entry.name}`));
}

// a submodule that was checked out holds its own repository below this worktree's git directory, so its commits
// and changes go with the worktree. each is one thing, keyed by its state, and `isClean` says that every one is
// at the commit that is recorded for it, with nothing changed in it.
async function submodulesOf(git, root, links, platform, prefix = '') {
  const found = { things: [], isClean: true };
  for (const { path, sha } of links) {
    const folder = join(root, path);
    const name = `${prefix}${path}`;
    if (!await exists(join(folder, '.git'))) {
      const files = await strays(folder, name);
      found.things.push(...files);
      found.isClean &&= !files.length;
      continue;
    }
    try {
      const inside = await openRoot(git, folder, platform);
      const { files, links: nested } = await changesOf(inside, folder);
      const below = await submodulesOf(git, folder, nested, platform, `${name}/`);
      const head = (await inside.git(['rev-parse', 'HEAD'])).trim();
      const refs = await inside.git(['for-each-ref', '--format=%(objectname)']);
      found.things.push(thing('submodule', `${name}:${digest(refs, head, files.map(file => file.key))}`, name), ...below.things);
      found.isClean &&= head === sha && !files.length && below.isClean;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      found.things.push(thing('submodule', `${name}:unreadable:${await stampOf(folder)}`, `${name} (cannot be read)`));
      found.isClean = false;
    }
  }
  return found;
}

async function stashesOf(repository, branches, commits) {
  const fields = (await repository.git(['stash', 'list', '--no-show-signature', '-z', '--format=%H%x00%P%x00%gs'])).split('\0');
  const found = [];
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const [commit, parents, subject] = [fields[index].trim(), fields[index + 1], fields[index + 2]];
    const isOnBranch = branches.some(branch => subject.startsWith(`WIP on ${branch}: `) || subject.startsWith(`On ${branch}: `));
    if (isOnBranch || commits.has(parents.split(' ')[0])) found.push(thing('stash', commit, subject));
  }
  return found;
}

async function namedCommits(repository, shas, kind) {
  const found = [];
  for (const sha of shas) {
    const name = found.length < NAMED_COMMITS ? (await repository.git(['rev-list', '--max-count=1', '--no-commit-header', '--format=%h %s', sha])).trim() : sha.slice(0, 12);
    found.push(thing(kind, sha, name));
  }
  return found;
}

const resolves = async (repository, revision) => (await repository.attempt(['rev-parse', '--verify', '--quiet', '--end-of-options', `${revision}^{commit}`])).code === 0;

async function defaultBranch(repository) {
  for (const args of [['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'], ['symbolic-ref', '--quiet', 'HEAD']]) {
    const name = (await repository.attempt(args)).stdout.trim();
    if (name && await resolves(repository, name)) return name;
  }
  return null;
}

const isAncestor = async (repository, commit, of) => (await repository.attempt(['merge-base', '--is-ancestor', commit, of])).code;

// the commits that deleting the branch at `tip` would lose, by the guide's tests. with a head from the hosting
// service or the human, a tip that is not in it has unmerged commits; without a usable one, the default branch or
// a remote-tracking branch may hold the tip.
export async function unmergedCommits(repository, tip, head) {
  const inHead = head ? await isAncestor(repository, tip, head) : 128;
  if (inHead === 0) return [];
  const main = await defaultBranch(repository);
  if (inHead !== 1) {
    if (main && await isAncestor(repository, tip, main) === 0) return [];
    const remote = await repository.attempt(['for-each-ref', '--count=1', `--contains=${tip}`, 'refs/remotes']);
    if (remote.code === 0 && remote.stdout.trim()) return [];
  }
  const except = [...head && await resolves(repository, head) ? [head] : [], ...main ? [main] : []];
  const listed = (await repository.git(['rev-list', tip, '--not', ...except, '--remotes'])).split('\n').filter(Boolean);
  // nothing left to list still leaves a tip that could not be verified.
  return namedCommits(repository, listed.length ? listed : [tip], 'commit');
}

// true when the branch's tip is in the pull request's head, after fetching it when it is not the tip itself.
export async function isTipQualified(repository, branch, tip, head) {
  if (!tip || !head) return false;
  if (tip !== head) await repository.attempt(['fetch', '--quiet', '--no-recurse-submodules', 'origin', `refs/heads/${branch}`], { timeout: FETCH_MS });
  return await isAncestor(repository, tip, head) === 0;
}

// the registration of the worktree, and the registrations that lie inside its folder.
async function registrations(repository, place, platform) {
  const real = await realPath(place.path, platform);
  const nestedWorktrees = [];
  for (const entry of await worktrees(repository)) {
    const path = await realPath(entry.path, platform);
    if (!isSamePath(path, real, platform) && isWithin(real, path, platform)) nestedWorktrees.push(entry.path);
  }
  return { tree: await registration(repository, place, platform), nestedWorktrees };
}

// the `.git` file that a linked worktree's git folder points to, or null.
async function gitFileOf(folder) {
  const written = await readOptional(join(folder, 'gitdir'));
  return written?.trim() ? resolve(folder, written.trim()) : null;
}

// where the launch's worktree went with `git worktree move`, or null. it is told by the branch, or by the name
// that git gave its git folder after the folder that it was made at.
export async function movedTo(repository, place, platform = process.platform) {
  if (await exists(place.path) || await registration(repository, place, platform)) return null;
  const [, ...linked] = await worktrees(repository);
  const onBranch = linked.find(tree => tree.branch === `refs/heads/${place.branch}`);
  if (onBranch) return await exists(onBranch.path) ? onBranch.path : null;
  const { common } = await gitFolders(repository);
  const gitFile = await gitFileOf(join(common, 'worktrees', basename(place.path)));
  return gitFile && await exists(gitFile) ? dirname(gitFile) : null;
}

// the git folder of the linked worktree that is registered at `place`, or null.
async function gitFolderOf(repository, place, platform) {
  const real = await realPath(place.path, platform);
  for (const folder of (await gitFolders(repository)).linked) {
    const gitFile = await gitFileOf(folder);
    if (gitFile && isSamePath(await realPath(dirname(gitFile), platform), real, platform)) return folder;
  }
  return null;
}

const operationsIn = async (folder, platform) => {
  const found = [];
  for (const [file, name] of OPERATIONS) if (await exists(pathFor(platform).join(folder, file))) found.push(thing('operation', file, name));
  return found;
};

// the repositories of the submodules that were checked out in a worktree lie in its git folder.
async function submoduleData(folder) {
  const modules = join(folder, 'modules');
  if (!await exists(modules) || !(await readdir(modules)).length) return [];
  return [thing('submodule', `data:${await stampOf(modules)}`, 'submodule data of this worktree')];
}

// what goes with the registration of a worktree whose folder is gone: `git worktree remove` deletes its git
// folder, with what is staged, what is under way and the submodules' repositories.
async function registrationLoss(repository, place, platform) {
  const folder = await gitFolderOf(repository, place, platform);
  if (!folder) return [];
  const staged = [];
  // without an index, the checkout never ran.
  if (await exists(join(folder, 'index'))) {
    const fields = records(await repository.git([`--git-dir=${folder}`, 'diff-index', '--cached', '--raw', '--no-renames', '--ignore-submodules=none', '-z', 'HEAD', '--'], { maxBytes: LISTING_BYTES }));
    for (let index = 0; index + 1 < fields.length; index += 2) staged.push(thing('file', `staged:${fields[index + 1]}:${fields[index].split(' ')[3]}`, fields[index + 1]));
  }
  return [...await operationsIn(folder, platform), ...staged, ...await submoduleData(folder)];
}

// everything that stands in the way of, or goes with, the removal of a launch's worktree. `things` is what a
// removal of the folder loses; `stashes` stay in the repository but lose their place. where everything stays
// anyway, `isKept` leaves what would be lost unread.
export async function worktreeState(git, place, platform = process.platform, { isKept = false } = {}) {
  const repository = await reopenRepository(git, place.main, platform);
  const tip = (await repository.attempt(['rev-parse', '--verify', '--quiet', `refs/heads/${place.branch}`])).stdout.trim();
  const state = { repository, tip, hasFolder: await exists(place.path), tree: null, nestedWorktrees: [], things: [], stashes: [], ignored: [], isClean: true, isUnpopulated: false, isRedirected: false, movedTo: null, unreadableReason: null };
  if (!place.made?.folder) {
    state.hasFolder = false;
    state.stashes = await stashesOf(repository, [place.branch], new Set());
    return state;
  }
  Object.assign(state, await registrations(repository, place, platform));
  state.isRedirected = !isSamePath(await realPath(place.path, platform), place.real, platform);
  state.movedTo = await movedTo(repository, place, platform);
  let checkout = null;
  if (state.tree && state.hasFolder && !state.isRedirected) {
    try { checkout = await openRoot(git, place.path, platform); }
    catch (error) {
      if (!(error instanceof Refusal)) throw error;
      state.unreadableReason = error.message;
    }
  }
  if (isKept) return state;
  const branches = [place.branch];
  const detached = new Set();
  if (state.tree?.locked) {
    const reason = state.tree.locked === true ? 'no reason given' : state.tree.locked;
    state.things.push(thing('locked', reason, `the worktree is locked: ${reason}`));
  }
  if (checkout) {
    const root = place.path;
    state.isUnpopulated = await isUnpopulated(git, root, platform);
    const gitDirectory = (await checkout.git(['rev-parse', '--absolute-git-dir'])).trim();
    if (!state.isUnpopulated) {
      const { files, links } = await changesOf(checkout, root);
      const submodules = await submodulesOf(git, root, links, platform);
      state.isClean = !files.length && submodules.isClean;
      state.things.push(...files, ...submodules.things);
      if (!submodules.things.length) state.things.push(...await submoduleData(gitDirectory));
      state.ignored = statusEntries(await checkout.git(['status', '--porcelain=v1', '-z', '--ignored', '--untracked-files=normal', '--ignore-submodules=all'], { maxBytes: LISTING_BYTES }))
        .filter(entry => entry.code === '!!').map(entry => entry.path);
    }
    state.things.push(...await operationsIn(gitDirectory, platform));
    const head = await checkout.attempt(['symbolic-ref', '--quiet', 'HEAD']);
    if (head.code === 0) branches.push(head.stdout.trim().replace(/^refs\/heads\//, ''));
    else {
      const only = (await checkout.git(['rev-list', 'HEAD', '--not', '--branches', '--remotes'])).split('\n').filter(Boolean);
      for (const sha of only) detached.add(sha);
      state.things.push(...await namedCommits(repository, only, 'detached'));
    }
  } else if (state.tree) {
    if (!state.hasFolder) {
      state.things.push(...await registrationLoss(repository, place, platform));
      state.isClean = !state.things.some(entry => ['file', 'submodule'].includes(entry.kind));
    }
    if (state.tree.detached) {
      const only = (await repository.git(['rev-list', state.tree.HEAD, '--not', '--branches', '--remotes'])).split('\n').filter(Boolean);
      state.things.push(...await namedCommits(repository, only, 'detached'));
    }
  }
  if (tip) for (const sha of (await repository.git(['rev-list', tip, '--not', '--remotes', '--max-count=200'])).split('\n').filter(Boolean)) detached.add(sha);
  state.stashes = await stashesOf(repository, [...new Set(branches)], detached);
  return state;
}
