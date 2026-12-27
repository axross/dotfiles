// what removing a launch's worktree, branch or directory would lose, read from git and the files. nothing here
// changes anything. each thing has a key, so that a later look can tell whether there is more to lose.
import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Refusal } from './errors.mjs';
import { FETCH_MS, worktrees } from './git.mjs';
import { isWithin, pathFor, realPath, samePath } from './platform.mjs';
import { digest } from './store.mjs';
import { exists, openRepository } from './workspace.mjs';

const OPERATIONS = [
  ['rebase-merge', 'a rebase in progress'], ['rebase-apply', 'a rebase or am in progress'], ['MERGE_HEAD', 'a merge in progress'],
  ['CHERRY_PICK_HEAD', 'a cherry-pick in progress'], ['REVERT_HEAD', 'a revert in progress'], ['sequencer', 'a sequence of commits in progress'],
  ['BISECT_LOG', 'a bisect in progress'],
];
const NAMED_COMMITS = 20;
const GITLINK = '160000';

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
  if (!await exists(place.path)) return { exists: false, things: [] };
  return { exists: true, things: (await walk(place.path)).map(entry => thing('file', `${entry.name}:${entry.stamp}`, entry.name)) };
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

// files that git was told not to look at, and that differ from what it holds.
async function hiddenChanges(checkout, root) {
  const flagged = records(await checkout.git(['ls-files', '-v', '-z'])).filter(entry => /^[a-zS] /.test(entry)).map(entry => entry.slice(2));
  const found = [];
  for (const path of flagged) {
    if (await stampOf(join(root, path)) === 'gone') continue;
    const held = (await checkout.git(['ls-files', '-s', '-z', '--', path])).split(/\s/)[1];
    const now = (await checkout.git(['hash-object', '--', path])).trim();
    if (held !== now) found.push(thing('file', `${path}:${now}`, path));
  }
  return found;
}

// a submodule that was checked out holds its own repository below this worktree's git directory, so its commits
// and changes go with the worktree.
async function submodules(git, checkout, root, gitDirectory) {
  const found = [];
  const links = records(await checkout.git(['ls-files', '-s', '-z'])).filter(entry => entry.startsWith(`${GITLINK} `)).map(entry => entry.slice(entry.indexOf('\t') + 1));
  for (const path of links) {
    if (!await exists(join(root, path, '.git'))) continue;
    let state = 'unreadable';
    try {
      const inside = await git.open(join(root, path));
      const changes = statusEntries(await inside.git(['status', '--porcelain=v1', '-z', '--untracked-files=all']));
      const stamps = await Promise.all(changes.map(async entry => [entry.code, entry.path, await stampOf(join(root, path, entry.path))]));
      state = digest((await inside.git(['for-each-ref', '--format=%(objectname)'])), (await inside.git(['rev-parse', 'HEAD'])), stamps);
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
    }
    found.push(thing('submodule', `${path}:${state}`, path));
  }
  const modules = join(gitDirectory, 'modules');
  if (!found.length && await exists(modules) && (await readdir(modules)).length) found.push(thing('submodule', 'data', 'submodule data of this worktree'));
  return found;
}

async function stashesOf(repository, branches, commits) {
  const fields = (await repository.git(['stash', 'list', '-z', '--format=%H%x00%P%x00%gs'])).split('\0');
  const found = [];
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const [commit, parents, subject] = [fields[index].trim(), fields[index + 1], fields[index + 2]];
    const onBranch = branches.some(branch => subject.startsWith(`WIP on ${branch}: `) || subject.startsWith(`On ${branch}: `));
    if (onBranch || commits.has(parents.split(' ')[0])) found.push(thing('stash', commit, subject));
  }
  return found;
}

async function namedCommits(repository, shas, kind) {
  const found = [];
  for (const sha of shas) {
    const name = found.length < NAMED_COMMITS ? (await repository.git(['log', '-1', '--format=%h %s', sha])).trim() : sha.slice(0, 12);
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
export async function tipQualifies(repository, branch, tip, head) {
  if (!tip || !head) return false;
  if (tip !== head) await repository.attempt(['fetch', '--quiet', '--no-recurse-submodules', 'origin', `refs/heads/${branch}`], { timeout: FETCH_MS });
  return await isAncestor(repository, tip, head) === 0;
}

// the registration of the worktree, and the registrations that lie inside its folder.
async function registrations(repository, place, platform) {
  const real = await realPath(place.path, platform);
  let tree = null;
  const inside = [];
  for (const entry of await worktrees(repository)) {
    const path = await realPath(entry.path, platform);
    if (samePath(path, real, platform)) tree = entry;
    else if (isWithin(real, path, platform)) inside.push(entry.path);
  }
  return { tree, inside };
}

// everything that stands in the way of, or goes with, the removal of a launch's worktree. `things` is what a
// removal of the folder loses; `stashes` stay in the repository but lose their place.
export async function worktreeState(git, place, platform = process.platform) {
  const repository = await openRepository(git, place.main, platform);
  const tip = (await repository.attempt(['rev-parse', '--verify', '--quiet', `refs/heads/${place.branch}`])).stdout.trim();
  const state = { repository, tip, exists: await exists(place.path), tree: null, inside: [], things: [], stashes: [], ignored: [], isClean: true, isUnpopulated: false, leadsElsewhere: false };
  if (!place.made?.folder) {
    state.exists = false;
    state.stashes = await stashesOf(repository, [place.branch], new Set());
    return state;
  }
  Object.assign(state, await registrations(repository, place, platform));
  state.leadsElsewhere = !samePath(await realPath(place.path, platform), place.real, platform);
  const branches = [place.branch];
  const detached = new Set();
  if (state.tree?.locked) {
    const reason = state.tree.locked === true ? 'no reason given' : state.tree.locked;
    state.things.push(thing('locked', reason, `the worktree is locked: ${reason}`));
  }
  if (state.tree && state.exists && !state.leadsElsewhere) {
    const root = place.path;
    const entries = await readdir(root);
    state.isUnpopulated = entries.every(name => name === '.git');
    const checkout = await git.open(root);
    const gitDirectory = (await checkout.git(['rev-parse', '--absolute-git-dir'])).trim();
    if (!state.isUnpopulated) {
      const changes = statusEntries(await checkout.git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=none']));
      state.isClean = !changes.length;
      for (const { code, path } of changes) state.things.push(thing('file', `${code}:${path}:${await stampOf(join(root, path))}`, path));
      state.things.push(...await hiddenChanges(checkout, root), ...await submodules(git, checkout, root, gitDirectory));
      state.ignored = statusEntries(await checkout.git(['status', '--porcelain=v1', '-z', '--ignored', '--untracked-files=normal']))
        .filter(entry => entry.code === '!!').map(entry => entry.path);
    }
    for (const [file, name] of OPERATIONS) if (await exists(pathFor(platform).join(gitDirectory, file))) state.things.push(thing('operation', file, name));
    const head = await checkout.attempt(['symbolic-ref', '--quiet', 'HEAD']);
    if (head.code === 0) branches.push(head.stdout.trim().replace(/^refs\/heads\//, ''));
    else {
      const only = (await checkout.git(['rev-list', 'HEAD', '--not', '--branches', '--remotes'])).split('\n').filter(Boolean);
      for (const sha of only) detached.add(sha);
      state.things.push(...await namedCommits(repository, only, 'detached'));
    }
  } else if (state.tree?.detached) {
    const only = (await repository.git(['rev-list', state.tree.HEAD, '--not', '--branches', '--remotes'])).split('\n').filter(Boolean);
    state.things.push(...await namedCommits(repository, only, 'detached'));
  }
  if (tip) for (const sha of (await repository.git(['rev-list', tip, '--not', '--remotes', '--max-count=200'])).split('\n').filter(Boolean)) detached.add(sha);
  state.stashes = await stashesOf(repository, [...new Set(branches)], detached);
  return state;
}
