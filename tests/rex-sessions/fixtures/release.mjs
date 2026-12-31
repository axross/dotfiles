// a launch as a release finds it, and what the release tests send. `launch` writes what a start leaves behind,
// without running one, so that each case takes a fraction of the time.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { launchPrompt } from '../../../config/dot_agents/bin/rex-sessions/launch.mjs';
import { launchCommandDigest } from '../../../config/dot_agents/bin/rex-sessions/occupant.mjs';
import { REMOVE_ALL } from '../../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { LAUNCH_MARK } from '../../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { createWorld, named } from './harness.mjs';
import { CREATED } from './world-table.mjs';

export const CHILD = '33333333-3333-4333-8333-333333333333';
export const LAUNCH = 'launch-0000000000000001';
export const BRANCH = 'fix/retries';

export const release = (connection, extra = {}) => connection.call('release_session', { action: { type: 'release', target: LAUNCH, ...extra } });
export const independent = connection => connection.call('release_session', { action: { type: 'make_independent' } });

// answers the questions in turn. a function runs first, as what happens while the question is open.
export const answering = (...replies) => (params, number) => {
  const reply = replies[number - 1];
  if (reply === undefined) return { action: 'decline' };
  return reply instanceof Function ? reply(params) : accept(reply);
};
export const accept = (choice, head) => ({ action: 'accept', content: { choice, ...head === undefined ? {} : { head } } });

export const commit = (world, folder, file, text = 'work\n') => {
  mkdirSync(dirname(join(folder, file)), { recursive: true });
  writeFileSync(join(folder, file), text);
  world.git(folder, 'add', file);
  world.git(folder, 'commit', '--quiet', '-m', `add ${file}`);
  return world.git(folder, 'rev-parse', 'HEAD');
};

// makes origin look like a GitHub repository. its fetches fail at once, as for a deleted remote branch.
function onGitHub(world) {
  writeFileSync(join(world.home, '.gitconfig'), '[protocol "https"]\n\tallow = never\n');
  world.git(world.repo, 'remote', 'set-url', 'origin', 'https://github.com/acme/widgets.git');
}

// replaces the world's git by one that runs `before` and `after` around the commands that hold `pattern`.
export async function aroundGit(world, pattern, { before = ':', after = ':' }) {
  await world.script(join(world.stubs, 'git'), [
    `case " $* " in *" ${pattern} "*) ${before}`, `'${world.realGit}' "$@"; rc=$?`, after, 'exit $rc ;; esac', `exec '${world.realGit}' "$@"`,
  ].join('\n'));
}

export function pulls(world, ...list) {
  world.update(state => { state.pulls = list.map(pull => ({ branch: BRANCH, ...pull })); });
}

export const ghCalls = world => existsSync(`${join(world.root, 'world.json')}.gh`)
  ? readFileSync(`${join(world.root, 'world.json')}.gh`, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];

export const recordFile = (world, id = LAUNCH) => join(world.stateRoot, 'records', `${id}.json`);
export const readRecord = (world, id = LAUNCH) => existsSync(recordFile(world, id)) ? JSON.parse(readFileSync(recordFile(world, id), 'utf8')) : null;
export function writeRecord(world, change, id = LAUNCH) {
  const record = readRecord(world, id);
  change(record);
  writeFileSync(recordFile(world, id), JSON.stringify(record));
}

// a parent session and the record, worktree or directory and pane of one launch of it.
export async function launch(t, {
  kind = 'child', accepted = true, outcome, type = 'worktree', branch = BRANCH, existing = false, stage, host = 'claude', github = true,
  parentHost = 'claude', withNamesake = false,
} = {}) {
  const world = await createWorld(t);
  const parentSession = world.addSession({ host: parentHost });
  const base = world.git(world.repo, 'rev-parse', 'HEAD');
  const folder = type === 'worktree' ? join(world.repo, '.claude', 'worktrees', branch.replaceAll('/', '-'))
    : join(`${world.stateRoot}-work`, 'trace-0a1b2c');
  const brief = `${folder}.brief.md`;
  // another worktree with the folder's name, made first, so that git numbers the git folder of the launch's own.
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
  const info = lstatSync(folder, { bigint: true });
  Object.assign(place, { device: String(info.dev), inode: String(info.ino), real: realpathSync(folder) });
  writeFileSync(brief, `# Started session\n\nWorktree: ${folder}\nLaunch: ${LAUNCH}\n`);

  // the pane runs before the server's first look, as the one that the launch opened.
  const childSession = world.addSession({ host, conversation: CHILD, cwd: folder, mod: host === 'claude' });
  if (host === 'claude') {
    const file = sessionFile(world, childSession.hostPid);
    writeFileSync(file, JSON.stringify({ sessionId: CHILD, cwd: folder, status: 'idle' }));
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
    version: 1, launch_id: LAUNCH, request_key: 'key-1', request_hash: 'x', created_at: Date.now(), stage: stage ?? (accepted ? 'accepted' : 'launched'),
    kind, label: 'Trace retries', placement: 'same_session', task: 'Trace.', reply_language: 'Japanese', issue: null, forbid: [],
    agent: { mode: 'auto', complexity: 'moderate' }, workspace,
    repository: type === 'worktree' ? world.repo : null, own_repository: type === 'worktree' ? world.repo : null,
    parent: { host: parentHost, conversation: parentSession.conversation, session: 'session-1', window: 'window-1', block: parentSession.blockId },
    approvals: {}, attempts: [], choice: { host, model, effort }, place, pane,
    child: accepted ? { host, conversation: CHILD, accepted_at: Date.now() } : null,
    outcome: outcome ?? null, ...outcome ? { summary: 'Traced it.', reported_at: Date.now() } : {},
  };
  mkdirSync(join(world.stateRoot, 'records'), { recursive: true });
  writeFileSync(recordFile(world), JSON.stringify(record));
  if (github) onGitHub(world);

  const connectParent = options => world.connect(parentSession, options);
  const connectChild = options => world.connect(childSession, options);
  const head = () => world.git(world.repo, 'rev-parse', `refs/heads/${branch}`);
  const blocks = () => world.read().blocks.map(block => block.block_id);
  return {
    world, parentSession, childSession, folder, namesake, brief, branch, base, head, connectParent, connectChild,
    childSessionFile: sessionFile(world, childSession.hostPid),
    paneOpen: () => blocks().includes(childSession.blockId),
    closed: () => world.read().log.some(args => args[0] === 'block' && args[1] === 'close'),
    hasBranch: () => world.branches().includes(branch),
    hasFolder: () => existsSync(folder),
    // the program of the child's pane is gone and its pane with it.
    endChild: () => {
      world.update(state => {
        state.blocks = state.blocks.filter(block => block.block_id !== childSession.blockId);
        state.processes = state.processes.filter(entry => entry.pid !== childSession.hostPid);
      });
    },
    records: () => readdirSync(join(world.stateRoot, 'records')),
  };
}

// a launch on GitHub whose pull request is merged at the branch's tip, so that a release removes everything
// without asking.
export async function merged(t, { commits = true, ...options } = {}) {
  const made = await launch(t, { outcome: 'merged', ...options });
  if (commits) commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  return made;
}

// where the Claude Code process `pid` publishes its session.
export const sessionFile = (world, pid) => join(world.home, '.claude', 'sessions', `${pid}.json`);

export const everything = made => [made.paneOpen(), made.hasFolder(), made.hasBranch()];

// an answer's status with why: its own reason, or else those of what it kept.
export const why = answer => [answer.status, ...new Set(answer.reason ? [answer.reason] : answer.kept.map(entry => entry.reason))];
export const ALL = REMOVE_ALL;
export const CHOSEN = 'the human chose to keep everything';
export const UNANSWERED = 'the question was not answered, so everything is kept';
export const NO_PULL_REQUEST = 'no pull request: the branch stays';
export const UNKNOWN_PULL = 'the state of the pull request is not known; everything is kept';
export const BY_CALLER = 'the caller chose to keep it';
