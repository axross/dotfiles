// build the launch record directly so removal tests need no running agent.
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { launchPrompt } from '../../../config/dot_agents/bin/rex-sessions/launch.mjs';
import { launchCommandDigest } from '../../../config/dot_agents/bin/rex-sessions/occupant.mjs';
import { REMOVE_ALL } from '../../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { LAUNCH_MARK, briefText } from '../../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { choose, createWorld, named, quoted } from './harness.mjs';
import { CREATED } from './world-table.mjs';

const CHILD = '33333333-3333-4333-8333-333333333333';
export const OTHER_CONVERSATION = '44444444-4444-4444-8444-444444444444';
export const LAUNCH = 'launch-0000000000000001';
const BRANCH = 'fix/retries';
export const ALL = REMOVE_ALL;
export const CHOSEN = 'the human chose to keep everything';
export const UNANSWERED = 'the question was not answered, so everything is kept';
export const NO_PULL_REQUEST = 'no pull request: the branch stays';
export const UNKNOWN_PULL = 'the state of the pull request is not known; everything is kept';
export const BY_CALLER = 'the caller chose to keep it';
export const release = (connection, extra = {}) => connection.call('release_session', { action: { type: 'release', target: LAUNCH, ...extra } });
export const independent = connection => connection.call('release_session', { action: { type: 'make_independent' } });
export const answering = (...replies) => (params, number) => {
  const reply = replies.length === 1 ? replies[0] : replies[number - 1];
  if (reply === undefined) return { action: 'decline' };
  return typeof reply === 'function' ? reply(params) : choose(reply);
};
export const everything = made => [made.paneOpen(), made.hasFolder(), made.hasBranch()];
export function assertNothingGone(made) {
  assert.ok(made.paneOpen(), 'pane is still open');
  assert.ok(made.hasFolder(), 'folder still exists');
  assert.ok(made.hasBranch(), 'branch still exists');
  assert.equal(made.closed(), false, 'no pane was closed');
}

export const why = answer => [answer.status, ...new Set(answer.reason ? [answer.reason] : answer.kept.map(entry => entry.reason))];

export function commit(world, folder, file, text = 'work\n') {
  writeFileSync(join(folder, file), text);
  world.git(folder, 'add', file);
  world.git(folder, 'commit', '--quiet', '-m', `add ${file}`);
}

export function onGitHub(world) {
  writeFileSync(join(world.home, '.gitconfig'), '[protocol "https"]\n\tallow = never\n');
  world.git(world.repo, 'remote', 'set-url', 'origin', 'https://github.com/acme/widgets.git');
}

export function pullsFor(world, branch) {
  return (...list) => world.update(state => { state.pulls = list.map(pull => ({ branch, ...pull })); });
}

export const pulls = (world, pull) => pullsFor(world, BRANCH)(pull);

export const ghCalls = world => readFileSync(join(world.root, 'world.json.gh'), 'utf8').trim().split('\n').map(line => JSON.parse(line));

// replaces the world's git by one that runs `before` and `after` around the commands that hold `pattern`.
export async function aroundGit(world, pattern, { before = ':', after = ':' }) {
  await world.script(join(world.stubs, 'git'), [
    `case " $* " in *" ${pattern} "*) ${before}`, `${quoted(world.realGit)} "$@"; rc=$?`, after, 'exit $rc ;; esac', `exec ${quoted(world.realGit)} "$@"`,
  ].join('\n'));
}

export const recordFile = (world, id = LAUNCH) => join(world.stateRoot, 'records', `${id}.json`);
export const readRecord = world => JSON.parse(readFileSync(recordFile(world), 'utf8'));

export function grandchild(made, overrides) {
  const current = readRecord(made.world);
  const { host, conversation, blockId } = made.childSession;
  const { session, window } = current.pane;
  const record = {
    ...current, launch_id: 'launch-00000000000000aa', request_key: 'key-2', request_hash: 'y',
    parent: { host, conversation, session, window, block: blockId },
    workspace: { type: 'directory' }, repository: null, own_repository: null,
    choice: null, place: null, pane: null, child: null, outcome: null,
    summary: undefined, reported_at: undefined, release: undefined, ...overrides,
  };
  writeFileSync(recordFile(made.world, record.launch_id), JSON.stringify(record));
  return record;
}

export function writeRecord(world, change) {
  const record = readRecord(world);
  change(record);
  writeFileSync(recordFile(world), JSON.stringify(record));
}

export function directoryIdentity(folder) {
  const { dev, ino } = lstatSync(folder, { bigint: true });
  return { device: String(dev), inode: String(ino) };
}

export function trackRoot(world, root) {
  writeRecord(world, record => {
    record.place.root = root;
    record.place.root_identity = directoryIdentity(root);
    record.place.made.root = true;
  });
}

// a parent session and the record, worktree or directory and pane of one launch of it.
export async function launch(t, {
  accepted = true, type = 'worktree', existing = false, host = 'claude', parentHost = 'claude', kind = 'child', outcome, withNamesake = false,
} = {}) {
  const world = await createWorld(t);
  const parentSession = world.addSession({ host: parentHost });
  const branch = BRANCH;
  const base = world.git(world.repo, 'rev-parse', 'HEAD');
  const folder = type === 'worktree' ? join(world.repo, '.claude', 'worktrees', branch.replaceAll('/', '-'))
    : join(`${world.stateRoot}-work`, 'trace-0a1b2c');
  const brief = `${folder}.brief.md`;
  // create a same-name worktree first so git numbers the launch's git directory.
  const namesake = join(world.root, 'namesake', basename(folder));
  if (withNamesake) world.git(world.repo, 'worktree', 'add', '--quiet', '-b', 'namesake', namesake);
  let place;
  if (type === 'worktree') {
    if (existing) world.git(world.repo, 'branch', branch);
    else world.git(world.repo, 'update-ref', '--create-reflog', '-m', `rex-sessions ${LAUNCH}`, `refs/heads/${branch}`, base, '');
    world.git(world.repo, 'worktree', 'add', '--quiet', folder, branch);
    place = {
      type, main: world.repo, path: folder, brief, root: null, outside: false, branch, new_branch: !existing,
      base: existing ? null : 'origin/main', base_commit: base, made: { folder: true, brief: true, ...existing ? {} : { branch: true } },
      git_directory: world.git(folder, 'rev-parse', '--absolute-git-dir'),
    };
    writeFileSync(join(place.git_directory, LAUNCH_MARK), `${LAUNCH}\n`);
  } else {
    mkdirSync(folder, { recursive: true });
    place = { type, path: folder, brief, root: null, outside: false, made: { folder: true, brief: true } };
  }
  Object.assign(place, directoryIdentity(folder), { real: realpathSync(folder) });
  writeFileSync(brief, briefText(place, LAUNCH));

  // the pane runs before the server's first look, as the one that the launch opened.
  const childSession = world.addSession({ host, conversation: CHILD, cwd: folder, mod: host === 'claude' });
  if (host === 'claude') {
    const file = sessionFile(world, childSession.hostPid);
    writeFileSync(file, idleSession(CHILD, folder));
  }
  const command = [host, launchPrompt(LAUNCH)];
  const pane = world.update(state => {
    const block = state.blocks.find(entry => entry.block_id === childSession.blockId);
    const program = state.processes.find(entry => entry.pid === childSession.hostPid);
    state.processes = state.processes.filter(entry => entry.pid !== block.child.pid);
    Object.assign(program, { ppid: 1, args: command.join(' '), startedAt: CREATED });
    Object.assign(block, { child: { pid: childSession.hostPid, name: host }, label: 'Trace retries' });
    return {
      session: block.session_id, window: block.window_id, block: block.block_id, session_name: 'Main', name: block.label,
      child_pid: childSession.hostPid, child_started: CREATED, command_digest: launchCommandDigest(command, process.platform),
    };
  });

  const workspace = type === 'directory' ? { type } : { type: existing ? 'existing_branch' : 'new_branch', branch };
  const { model, effort } = named(host);
  const record = {
    version: 1, launch_id: LAUNCH, request_key: 'key-1', request_hash: 'x', created_at: Date.now(), stage: accepted ? 'accepted' : 'launched',
    kind, label: 'Trace retries', placement: 'same_session', task: 'Trace.', reply_language: 'Japanese', issue: null, forbid: [],
    agent: { mode: 'auto', complexity: 'moderate' }, workspace,
    repository: type === 'worktree' ? world.repo : null, own_repository: type === 'worktree' ? world.repo : null,
    parent: { host: parentSession.host, conversation: parentSession.conversation, session: 'session-1', window: 'window-1', block: parentSession.blockId },
    approvals: {}, attempts: [], choice: { host, model, effort }, place, pane,
    child: accepted ? { host, conversation: CHILD, accepted_at: Date.now() } : null,
    outcome: outcome ?? null, ...outcome ? { summary: 'Traced it.', reported_at: Date.now() } : {},
  };
  mkdirSync(join(world.stateRoot, 'records'), { recursive: true });
  writeFileSync(recordFile(world), JSON.stringify(record));
  if (outcome || (accepted && type === 'worktree')) onGitHub(world);

  const connectChild = options => world.connect(childSession, options);
  const exitChild = () => world.update(state => { state.processes = state.processes.filter(entry => entry.pid !== childSession.hostPid); });
  const head = () => world.git(world.repo, 'rev-parse', `refs/heads/${branch}`);
  return {
    world, parentSession, childSession, folder, namesake, brief, branch, base, head, connectChild,
    connectParent: options => world.connect(parentSession, options),
    exitChild,
    endChild: () => {
      exitChild();
      world.update(state => { state.blocks = state.blocks.filter(block => block.block_id !== childSession.blockId); });
    },
    paneOpen: () => world.read().blocks.some(block => block.block_id === childSession.blockId),
    closed: () => world.read().log.some(args => args[0] === 'block' && args[1] === 'close'),
    records: () => readdirSync(join(world.stateRoot, 'records')),
    hasBranch: () => world.branches().includes(branch),
    hasFolder: () => existsSync(folder),
  };
}

export const sessionState = (sessionId, cwd, status) => JSON.stringify({ sessionId, cwd, status });
export const idleSession = (sessionId, cwd) => sessionState(sessionId, cwd, 'idle');
export const sessionFile = (world, pid) => join(world.home, '.claude', 'sessions', `${pid}.json`);

export async function merged(t, options) {
  const made = await launch(t, { outcome: 'merged', ...options });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  return made;
}
