// inventory losses by stable keys so a second inspection can detect new work.
import { lstat, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Refusal } from './errors.mjs';
import { FETCH_MS, GITLINK, LISTING_BYTES, gitFolders, indexEntries } from './git.mjs';
import { pathFor, realPath, isSamePath, isWithin } from './platform.mjs';
import { digest, readOptional } from './store.mjs';
import { exists, gitDirectoryOf, isUnpopulated, ownershipFailure, ownsBranch, ownsDirectory, registrations, reopenRepository, tipOf } from './workspace.mjs';

const OPERATIONS = [
  ['rebase-merge', 'a rebase in progress'], ['rebase-apply', 'a rebase or am in progress'], ['MERGE_HEAD', 'a merge in progress'],
  ['CHERRY_PICK_HEAD', 'a cherry-pick in progress'], ['REVERT_HEAD', 'a revert in progress'], ['sequencer', 'a sequence of commits in progress'],
  ['BISECT_LOG', 'a bisect in progress'],
];
const NAMED_COMMITS = 20;
const SHORT_SHA = 12;

const thing = (kind, key, name) => ({ kind, key: `${kind}:${key}`, name });

async function infoOf(path) {
  try { return await lstat(path); }
  catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

export async function stampOf(path, markers) {
  const info = await infoOf(path);
  if (!info) return 'gone';
  if (!info.isDirectory()) return fileStamp(info);
  return digest((await walk(path, '', markers)).map(entry => [entry.name, entry.stamp]));
}

const fileStamp = (info, ctime = info.ctimeMs) => `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${ctime}`;

async function walk(folder, prefix = '', markers, found = []) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    // git status omits ignored folders, including checkouts registered with a different repository.
    if (markers && entry.name.toLowerCase() === '.git' && (!entry.isFile() || !markers.has(name))) {
      throw new Refusal('a nested checkout may belong to another repository');
    }
    if (entry.isDirectory()) await walk(path, name, markers, found);
    else found.push({ name, stamp: fileStamp(await lstat(path)) });
  }
  return found;
}

const fileLoss = (name, stamp) => thing('file', `${name}:${stamp}`, name);
export const currentFileLoss = (name, info, ctime) => fileLoss(name, fileStamp(info, ctime));
const filesIn = async (folder, prefix, markers) => (await walk(folder, prefix, markers))
  .map(entry => fileLoss(entry.name, entry.stamp));

export async function directoryLoss(place, { isRemoving = false } = {}) {
  if (!await exists(place.path)) return { hasFolder: false, things: [] };
  if (!await ownsDirectory(place)) throw new Refusal('the directory no longer belongs to this launch');
  return { hasFolder: true, things: await filesIn(place.path, '', isRemoving ? new Set() : undefined) };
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
  const entries = await indexEntries(checkout);
  const files = [];
  const ignored = [];
  const changes = statusEntries(await checkout.git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--ignored', '--untracked-files=all', '--ignore-submodules=all'], { maxBytes: LISTING_BYTES }));
  // the index can change without touching the working file or its two-letter status.
  const index = new Map();
  for (const { path, mode, sha, stage } of entries) {
    index.set(path, `${index.get(path) ?? ''}:${stage}:${mode}:${sha}`);
  }
  for (const { code, path } of changes) {
    if (code === '!!') {
      ignored.push(path);
      continue;
    }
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
  return { files, ignored, links: entries.filter(entry => entry.mode === GITLINK) };
}

// git can silently fall back to a containing repository when the nested checkout is missing.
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
  return filesIn(folder, path);
}

// submodule repositories live under the worktree's git directory and go with it.
async function submodulesOf(git, root, links, platform, directory, prefix = '') {
  const found = { things: [], ignored: [], isClean: true, markers: new Set() };
  const inspected = new Set();
  for (const { path, sha } of links) {
    const folder = join(root, path);
    const name = `${prefix}${path}`;
    const info = await infoOf(folder);
    if (!info?.isDirectory() || !await exists(join(folder, '.git'))) {
      const files = await strays(folder, name, info);
      for (const file of files) found.things.push(file);
      found.isClean &&= !files.length;
      continue;
    }
    try {
      const inside = await openRoot(git, folder, platform);
      const { files, ignored, links: nested } = await changesOf(inside, folder);
      const child = await gitDirectoryOf(inside);
      const below = await submodulesOf(git, folder, nested, platform, child, `${name}/`);
      const head = (await inside.git(['rev-parse', 'HEAD'])).trim();
      const refs = await inside.git(['for-each-ref', '--format=%(objectname)']);
      found.things.push(thing('submodule', `${name}:${digest(refs, head, files.map(file => file.key))}`, name), ...below.things);
      for (const path of ignored) found.ignored.push(`${name}/${path}`);
      for (const path of below.ignored) found.ignored.push(path);
      found.isClean &&= head === sha && !files.length && below.isClean;
      const resolved = await realPath(child, platform);
      inspected.add(resolved);
      // a gitlink alone cannot prove the checkout belongs to this worktree.
      const modules = join(await realPath(directory, platform), 'modules');
      if (isWithin(modules, resolved, platform) && !await exists(join(resolved, 'commondir'))) {
        found.markers.add(`${name}/.git`);
        for (const marker of below.markers) found.markers.add(marker);
      }
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      found.things.push(thing('submodule', `${name}:unreadable:${await stampOf(folder)}`, `${name} (cannot be read)`));
      found.isClean = false;
    }
  }
  const data = await submoduleData(join(directory, 'modules'), inspected, prefix);
  found.things.push(...data);
  found.isClean &&= !data.length;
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

const ancestryExitCode = async (repository, commit, of) => (await repository.attempt(['merge-base', '--is-ancestor', commit, of])).code;

async function revisions(repository, tip, ...excluded) {
  const output = await repository.git(['rev-list', tip, '--not', ...excluded], { maxBytes: LISTING_BYTES });
  return output.split('\n').filter(Boolean);
}

// fall back to the default branch or remote refs only when the supplied head is unusable.
export async function unmergedCommits(repository, tip, head) {
  const inHead = head ? await ancestryExitCode(repository, tip, head) : null;
  if (inHead === 0) return [];
  if (inHead !== 1) {
    const origin = await repository.attempt(['symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD']);
    const ref = origin.stdout.trim();
    if (origin.code === 0 && ref.startsWith('refs/remotes/origin/')) {
      const local = ref.replace('refs/remotes/origin/', 'refs/heads/');
      if (await ancestryExitCode(repository, tip, local) === 0) return [];
    }
    const remote = await repository.attempt(['for-each-ref', '--count=1', `--contains=${tip}`, 'refs/remotes']);
    if (remote.code === 0 && remote.stdout.trim()) return [];
  }
  const listed = await revisions(repository, tip, inHead === 1 ? head : '--remotes');
  // nothing left to list still leaves a tip that could not be verified.
  return namedCommits(repository, listed.length ? listed : [tip], 'commit');
}

export async function isTipQualified(repository, branch, tip, head) {
  if (!tip || !head) return false;
  if (tip !== head) await repository.attempt(['fetch', '--quiet', '--no-recurse-submodules', 'origin', `refs/heads/${branch}`], { timeout: FETCH_MS });
  return await ancestryExitCode(repository, tip, head) === 0;
}

// the `.git` file that a linked worktree's git folder points to, or null.
export async function gitFileOf(folder) {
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

async function submoduleData(modules, inspected = new Set(), prefix = '') {
  if (!await exists(modules)) return [];
  const data = [];
  for (const name of await readdir(modules)) {
    const path = join(modules, name);
    const real = await realPath(path);
    if ([...inspected].some(child => isSamePath(child, real))) continue;
    if ((await lstat(path)).isDirectory() && !await exists(join(path, 'HEAD'))) {
      data.push(...await submoduleData(path, inspected, `${prefix}${name}/`));
    } else data.push(thing('submodule', `data:${path}:${await stampOf(path)}`, `submodule data of this worktree (${prefix}${name})`));
  }
  return data;
}

// git removes this data even when only the registration remains.
async function registrationLoss(repository, folder, platform) {
  // without an index, the checkout never ran.
  const staged = await exists(join(folder, 'index')) ? (await stagedChanges(repository, folder)).map(stagedThing) : [];
  return [...await operationsIn(folder, platform), ...staged, ...await submoduleData(join(folder, 'modules'))];
}

export const hasFileLoss = things => things.some(entry => ['file', 'submodule'].includes(entry.kind));

// stashes survive removal but lose their association with the worktree.
export async function worktreeState(git, place, launchId, platform = process.platform, { isKept = false } = {}) {
  const repository = await reopenRepository(git, place.main, platform);
  const tip = await tipOf(repository, place.branch);
  const state = { repository, tip, hasFolder: await exists(place.path), tree: null, nestedWorktrees: [], things: [], stashes: [], ignored: [], isClean: true, isUnpopulated: false, isRedirected: false, movedTo: null, unreadableReason: null };
  state.markers = new Set(['.git']);
  if (place.made?.branch && tip && !await ownsBranch(repository, place, launchId)) {
    return { ...state, unreadableReason: 'the branch creation cannot be verified', isClean: false };
  }
  if (!place.made?.folder) {
    return { ...state, hasFolder: false, stashes: await stashesOf(repository, [place.branch], new Set()) };
  }
  Object.assign(state, await registrations(repository, place, platform));
  state.isRedirected = !isSamePath(await realPath(place.path, platform), place.real, platform);
  state.movedTo = await movedTo(place, launchId);
  if (state.hasFolder && !state.tree) state.unreadableReason = 'the worktree registration is missing';
  let checkout = null;
  let gitDirectory;
  if (state.tree && state.hasFolder && !state.isRedirected) {
    try {
      checkout = await openRoot(git, place.path, platform);
      gitDirectory = await gitDirectoryOf(checkout);
      state.unreadableReason = await ownershipFailure(place, gitDirectory, launchId, platform);
      if (!state.unreadableReason && !await ownsDirectory(place, platform)) state.unreadableReason = 'the worktree directory was replaced';
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      state.unreadableReason = error.message;
    }
  }
  if (state.tree && !state.hasFolder) {
    gitDirectory = await gitFolderOf(repository, place, platform);
    state.unreadableReason = await ownershipFailure(place, gitDirectory, launchId, platform);
  }
  if (state.unreadableReason || state.isRedirected) return { ...state, isClean: false };
  if (isKept) return state;
  const branches = [place.branch];
  const stashBases = new Set();
  if (state.tree?.locked) {
    const reason = state.tree.locked === true ? 'no reason given' : state.tree.locked;
    state.things.push(thing('locked', reason, `the worktree is locked: ${reason}`));
  }
  if (checkout) {
    const root = place.path;
    state.isUnpopulated = await isUnpopulated(git, root, platform);
    if (!state.isUnpopulated) {
      const { files, ignored, links } = await changesOf(checkout, root);
      const submodules = await submodulesOf(git, root, links, platform, gitDirectory);
      for (const marker of submodules.markers) state.markers.add(marker);
      state.isClean = !files.length && submodules.isClean;
      state.things = state.things.concat(files, submodules.things);
      state.ignored = ignored.concat(submodules.ignored);
    }
    state.things.push(...await operationsIn(gitDirectory, platform));
  } else if (state.tree && gitDirectory) {
    state.things.push(...await registrationLoss(repository, gitDirectory, platform));
    state.isClean = !hasFileLoss(state.things);
  }
  if (state.tree?.branch) branches.push(state.tree.branch.replace(/^refs\/heads\//, ''));
  if (state.tree?.detached) {
    const only = await revisions(repository, state.tree.HEAD, '--branches', '--remotes');
    for (const sha of only) stashBases.add(sha);
    state.things.push(...await namedCommits(repository, only, 'detached'));
  }
  if (tip) for (const sha of await revisions(repository, tip, '--remotes')) stashBases.add(sha);
  state.stashes = await stashesOf(repository, [...new Set(branches)], stashBases);
  return state;
}
