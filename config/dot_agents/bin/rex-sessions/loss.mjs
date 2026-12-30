// what removing a launch's worktree, branch or directory would lose, read from git and the files. nothing here
// removes anything; `isTipQualified` fetches from origin. each thing has a key, so that a later look can tell
// whether there is more to lose.
import { lstat, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Refusal } from './errors.mjs';
import { FETCH_MS, gitFolders, worktrees } from './git.mjs';
import { isWithin, pathFor, realPath, isSamePath } from './platform.mjs';
import { digest, readOptional } from './store.mjs';
import { exists, gitDirectoryOf, isUnpopulated, ownershipFailure, ownsBranch, ownsDirectory, registration, reopenRepository, tipOf } from './workspace.mjs';

const OPERATIONS = [
  ['rebase-merge', 'a rebase in progress'], ['rebase-apply', 'a rebase or am in progress'], ['MERGE_HEAD', 'a merge in progress'],
  ['CHERRY_PICK_HEAD', 'a cherry-pick in progress'], ['REVERT_HEAD', 'a revert in progress'], ['sequencer', 'a sequence of commits in progress'],
  ['BISECT_LOG', 'a bisect in progress'],
];
const NAMED_COMMITS = 20;
const SHORT_SHA = 12;
const GITLINK = '160000';
// the listings of a large repository are far longer than what other commands print.
const LISTING_BYTES = 256 * 1024 * 1024;

const thing = (kind, key, name) => ({ kind, key: `${kind}:${key}`, name });

async function infoOf(path) {
  try { return await lstat(path); }
  catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

async function stampOf(path) {
  const info = await infoOf(path);
  if (!info) return 'gone';
  if (!info.isDirectory()) return fileStamp(info);
  return digest((await walk(path)).map(entry => [entry.name, entry.stamp]));
}

const fileStamp = info => `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;

async function walk(folder, prefix = '') {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...await walk(path, name));
    else {
      const info = await lstat(path);
      found.push({ name, stamp: fileStamp(info) });
    }
  }
  return found;
}

export async function directoryLoss(place) {
  if (!await exists(place.path)) return { hasFolder: false, things: [] };
  if (!await ownsDirectory(place)) throw new Refusal('the directory no longer belongs to this launch');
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
    const [tag, mode, sha, stage] = entry.slice(0, tab).split(' ');
    return { tag, mode, sha, stage, path: entry.slice(tab + 1) };
  });
}

// what is staged and not committed, by git's own data. `gitDirectory` names a worktree whose folder is gone.
async function stagedChanges(repository, gitDirectory) {
  const fields = records(await repository.git([...gitDirectory ? [`--git-dir=${gitDirectory}`] : [], 'diff-index', '--cached', '--raw', '--no-renames', '--ignore-submodules=none', '-z', 'HEAD', '--'], { maxBytes: LISTING_BYTES }));
  const changes = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    const [before, after, , sha] = fields[index].slice(1).split(' ');
    changes.push({ before, after, sha, path: fields[index + 1] });
  }
  return changes;
}

const stagedThing = ({ path, after, sha }) => thing('file', `staged:${path}:${after}:${sha}`, path);

// what differs from what git holds in one checkout, and its gitlinks. git is kept out of the submodules, where
// their own configuration would count without these tools' settings; `submodulesOf` looks into each.
async function changesOf(checkout, root) {
  const entries = await held(checkout);
  const files = [];
  const changes = statusEntries(await checkout.git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all'], { maxBytes: LISTING_BYTES }));
  // The index can change without touching the working file or its two-letter status.
  const index = new Map();
  for (const { path, mode, sha, stage } of entries) {
    index.set(path, `${index.get(path) ?? ''}:${stage}:${mode}:${sha}`);
  }
  for (const { code, path } of changes) {
    const stamp = await stampOf(join(root, path));
    files.push(thing('file', `${code}:${path}:${stamp}:${index.get(path) ?? ''}`, path));
  }
  files.push(...(await stagedChanges(checkout)).filter(change => [change.before, change.after].includes(GITLINK)).map(stagedThing));
  const hidden = [];
  for (const { tag, mode, path, sha } of entries) {
    if (!/^[a-zS]$/.test(tag) || mode === GITLINK) continue;
    const info = await infoOf(join(root, path));
    if (!info && tag.toUpperCase() === 'S') continue;
    const expected = info?.mode & 0o100 ? '100755' : '100644';
    if (info?.isFile() && expected === mode) hidden.push({ path, sha });
    else files.push(thing('file', `${path}:${index.get(path)}:${info ? fileStamp(info) : 'gone'}`, path));
  }
  if (hidden.length) {
    const input = hidden.map(({ path }) => JSON.stringify(path)).join('\n') + '\n';
    const hashes = (await checkout.git(['hash-object', '--stdin-paths', '--no-filters'], { input, maxBytes: LISTING_BYTES })).trim().split('\n');
    hidden.forEach(({ path, sha }, i) => {
      if (sha !== hashes[i]) files.push(thing('file', `${path}:${index.get(path)}:${hashes[i]}`, path));
    });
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
async function strays(folder, path, info) {
  if (!info) return [];
  if (!info.isDirectory()) return [thing('file', `${path}:${await stampOf(folder)}`, path)];
  return (await walk(folder)).map(entry => thing('file', `${path}/${entry.name}:${entry.stamp}`, `${path}/${entry.name}`));
}

// a submodule that was checked out holds its own repository below this worktree's git directory, so its commits
// and changes go with the worktree. each is one thing, keyed by its state, and `isClean` says that every one is
// at the commit that is recorded for it, with nothing changed in it.
async function submodulesOf(git, root, links, platform, directory, prefix = '') {
  const found = { things: [], isClean: true };
  const inspected = new Set();
  for (const { path, sha } of links) {
    const folder = join(root, path);
    const name = `${prefix}${path}`;
    const info = await infoOf(folder);
    if (!info?.isDirectory() || !await exists(join(folder, '.git'))) {
      const files = await strays(folder, name, info);
      found.things.push(...files);
      found.isClean &&= !files.length;
      continue;
    }
    try {
      const inside = await openRoot(git, folder, platform);
      const { files, links: nested } = await changesOf(inside, folder);
      const child = await gitDirectoryOf(inside);
      const below = await submodulesOf(git, folder, nested, platform, child, `${name}/`);
      const head = (await inside.git(['rev-parse', 'HEAD'])).trim();
      const refs = await inside.git(['for-each-ref', '--format=%(objectname)']);
      found.things.push(thing('submodule', `${name}:${digest(refs, head, files.map(file => file.key))}`, name), ...below.things);
      found.isClean &&= head === sha && !files.length && below.isClean;
      inspected.add(child);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      found.things.push(thing('submodule', `${name}:unreadable:${await stampOf(folder)}`, `${name} (cannot be read)`));
      found.isClean = false;
    }
  }
  found.things.push(...await submoduleData(directory, inspected, prefix));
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
    const name = found.length < NAMED_COMMITS ? (await repository.git(['rev-list', '--max-count=1', '--no-commit-header', '--format=%h %s', sha])).trim() : sha.slice(0, SHORT_SHA);
    found.push(thing(kind, sha, name));
  }
  return found;
}

const isAncestor = async (repository, commit, of) => (await repository.attempt(['merge-base', '--is-ancestor', commit, of])).code;

// the commits that deleting the branch at `tip` would lose, by the guide's tests. with a head from the hosting
// service or the human, a tip that is not in it has unmerged commits; without a usable one, the default branch or
// a remote-tracking branch may hold the tip.
export async function unmergedCommits(repository, tip, head) {
  const inHead = head ? await isAncestor(repository, tip, head) : 128;
  if (inHead === 0) return [];
  if (inHead !== 1) {
    const origin = await repository.attempt(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']);
    const ref = origin.stdout.trim();
    if (origin.code === 0 && ref.startsWith('refs/remotes/origin/')) {
      const local = ref.replace('refs/remotes/origin/', 'refs/heads/');
      if (await isAncestor(repository, tip, local) === 0) return [];
    }
    const remote = await repository.attempt(['for-each-ref', '--count=1', `--contains=${tip}`, 'refs/remotes']);
    if (remote.code === 0 && remote.stdout.trim()) return [];
  }
  const listed = (await repository.git(['rev-list', tip, '--not', inHead === 1 ? head : '--remotes'])).split('\n').filter(Boolean);
  // nothing left to list still leaves a tip that could not be verified.
  return namedCommits(repository, listed.length ? listed : [tip], 'commit');
}

export async function isTipQualified(repository, branch, tip, head) {
  if (!tip || !head) return false;
  if (tip !== head) await repository.attempt(['fetch', '--quiet', '--no-recurse-submodules', 'origin', `refs/heads/${branch}`], { timeout: FETCH_MS });
  return await isAncestor(repository, tip, head) === 0;
}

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

export async function movedTo(place, launchId) {
  if (!place.git_directory || await exists(place.path)) return null;
  if (await ownershipFailure(place, place.git_directory, launchId, process.platform)) return null;
  const gitFile = await gitFileOf(place.git_directory);
  return gitFile && await exists(gitFile) ? dirname(gitFile) : null;
}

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
async function submoduleData(folder, inspected = new Set(), prefix = '') {
  const modules = join(folder, 'modules');
  if (!await exists(modules)) return [];
  const data = [];
  for (const name of await readdir(modules)) {
    const path = join(modules, name);
    if (!inspected.has(path)) data.push(thing('submodule', `data:${path}:${await stampOf(path)}`, `submodule data of this worktree (${prefix}${name})`));
  }
  return data;
}

// what goes with the registration of a worktree whose folder is gone: `git worktree remove` deletes its git
// folder, with what is staged, what is under way and the submodules' repositories.
async function registrationLoss(repository, folder, platform) {
  // without an index, the checkout never ran.
  const staged = await exists(join(folder, 'index')) ? (await stagedChanges(repository, folder)).map(stagedThing) : [];
  return [...await operationsIn(folder, platform), ...staged, ...await submoduleData(folder)];
}

// everything that stands in the way of, or goes with, the removal of a launch's worktree. `things` is what a
// removal of the folder loses; `stashes` stay in the repository but lose their place. where everything stays
// anyway, `isKept` leaves what would be lost unread.
export async function worktreeState(git, place, launchId, platform = process.platform, { isKept = false } = {}) {
  const repository = await reopenRepository(git, place.main, platform);
  const tip = await tipOf(repository, place.branch);
  const state = { repository, tip, hasFolder: await exists(place.path), tree: null, nestedWorktrees: [], things: [], stashes: [], ignored: [], isClean: true, isUnpopulated: false, isRedirected: false, movedTo: null, unreadableReason: null };
  if (place.made?.branch && tip && !await ownsBranch(repository, place, launchId)) {
    state.unreadableReason = 'the branch creation cannot be verified';
    state.isClean = false;
    return state;
  }
  if (!place.made?.folder) {
    state.hasFolder = false;
    state.stashes = await stashesOf(repository, [place.branch], new Set());
    return state;
  }
  Object.assign(state, await registrations(repository, place, platform));
  state.isRedirected = !isSamePath(await realPath(place.path, platform), place.real, platform);
  state.movedTo = await movedTo(place, launchId);
  if (state.hasFolder && !state.tree) state.unreadableReason = 'the worktree registration is missing';
  let checkout = null;
  let gitDirectory;
  if (state.tree && state.hasFolder && !state.isRedirected) {
    try {
      const opened = await openRoot(git, place.path, platform);
      gitDirectory = await gitDirectoryOf(opened);
      state.unreadableReason = await ownershipFailure(place, gitDirectory, launchId, platform);
      if (!state.unreadableReason && !await ownsDirectory(place, platform)) state.unreadableReason = 'the worktree directory was replaced';
      checkout = opened;
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      state.unreadableReason = error.message;
    }
  }
  if (state.tree && !state.hasFolder) {
    gitDirectory = await gitFolderOf(repository, place, platform);
    state.unreadableReason = await ownershipFailure(place, gitDirectory, launchId, platform);
  }
  if (state.unreadableReason || state.isRedirected) {
    state.isClean = false;
    return state;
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
    if (!state.isUnpopulated) {
      const { files, links } = await changesOf(checkout, root);
      const submodules = await submodulesOf(git, root, links, platform, gitDirectory);
      state.isClean = !files.length && submodules.isClean;
      state.things.push(...files, ...submodules.things);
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
    if (!state.hasFolder && gitDirectory) {
      state.things.push(...await registrationLoss(repository, gitDirectory, platform));
      state.isClean = !state.things.some(entry => ['file', 'submodule'].includes(entry.kind));
    }
    if (state.tree.detached) {
      const only = (await repository.git(['rev-list', state.tree.HEAD, '--not', '--branches', '--remotes'])).split('\n').filter(Boolean);
      state.things.push(...await namedCommits(repository, only, 'detached'));
    }
  }
  if (tip) for (const sha of (await repository.git(['rev-list', tip, '--not', '--remotes'], { maxBytes: LISTING_BYTES })).split('\n').filter(Boolean)) detached.add(sha);
  state.stashes = await stashesOf(repository, [...new Set(branches)], detached);
  return state;
}
