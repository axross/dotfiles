// a temporary machine: a home, a repository with an origin, stand-in programs and a fake rex world.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, readdirSync, renameSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { chmod, mkdtemp, readdir, readFile, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../../config/dot_agents/bin/rex-sessions/server.mjs';
import { lockWorld } from './world-lock.mjs';
import { processTableOf } from './world-table.mjs';
import { readLines } from '../../../config/dot_agents/bin/rex-sessions/protocol.mjs';
import { endProgram } from './world-exit.mjs';

const fixtures = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = join(fixtures, '..', '..', '..');
// only the stand-ins need it, and native Windows, which skips their tests, has no shell to ask.
const realGit = process.platform === 'win32' ? '' : execFileSync('/bin/sh', ['-c', 'command -v git']).toString().trim();

export const skip = process.platform === 'win32' && 'the stand-in programs are POSIX scripts';
export const YES = { action: 'accept', content: { choice: 'yes' } };
export const choose = choice => ({ action: 'accept', content: { choice } });
export const CALLER_CONVERSATION = '11111111-1111-4111-8111-111111111111';

const quoted = value => `'${value.replaceAll("'", "'\\''")}'`;

async function script(file, body) {
  // a stand-in here may be a link to the shared one, which must stay as it is.
  rmSync(file, { force: true });
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  await chmod(file, 0o755);
}

// rex is called dozens of times in a test, so one process answers for the whole test file.
async function rexServer(socket) {
  const server = spawn(process.execPath, [join(fixtures, 'rex-server.mjs'), socket], { stdio: ['pipe', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    server.once('exit', () => reject(new Error('the stand-in rex did not start')));
    server.stdout.once('data', resolve);
  });
  // neither it nor its pipes keep the test file running.
  server.unref();
  server.stdin.unref();
  server.stdout.unref();
}

// after one builtin line, only netcat is started. a slow answer is waited for by the process that was called, so
// that stopping it stops everything.
const rexScript = socket => [
  `r=$(printf '%s\\0' "$d/world.json" "$#" "$@" | /usr/bin/nc -U ${quoted(socket)})`,
  'head=${r%%',
  '*}',
  'body=${r#*',
  '}',
  'status=${head% *} wait=${head#* }',
  '[ "$wait" = 0 ] || exec /bin/sleep "$wait"',
  "printf '%s' \"${body%x}\"",
  'exit "$status"',
];

// the stand-ins are one script each for a whole test file, which every world links to: macOS checks a new
// executable when it first runs, which takes far longer than the run. a script finds its world above the link.
const STAND_INS = ['rex', 'claude', 'codex', 'mise', 'gh'];
let shared;
function sharedStandIns() {
  return shared ??= (async () => {
    const folder = await mkdtemp(join(tmpdir(), 'rex-stand-ins-'));
    process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
    const socket = join(folder, 'rex.sock');
    await rexServer(socket);
    for (const name of STAND_INS) {
      await script(join(folder, name), [
        'd=${0%/*}; while [ ! -f "$d/world.json" ]; do d=${d%/*}; [ -n "$d" ] || exit 127; done',
        ...name === 'rex' ? rexScript(socket) : [`exec ${quoted(process.execPath)} ${quoted(join(fixtures, `${name}.mjs`))} "$d/world.json" "$@"`],
      ].join('\n'));
    }
    return folder;
  })();
}

// a repository with its origin, made once for a whole test file and copied into each world: making one takes
// more than a tenth of a second of processes, and copying it takes a hundredth.
let template;
function templateRepository(env) {
  return template ??= (async () => {
    const folder = await realpath(await mkdtemp(join(tmpdir(), 'rex-repository-')));
    process.on('exit', () => rmSync(folder, { recursive: true, force: true }));
    const run = (...args) => execFileSync(realGit, args, { env: { ...env, HOME: folder }, stdio: 'ignore' });
    const repo = join(folder, 'repo');
    run('init', '--quiet', '--bare', '--initial-branch=main', join(folder, 'origin.git'));
    run('clone', '--quiet', join(folder, 'origin.git'), repo);
    writeFileSync(join(repo, 'README.md'), 'work\n');
    for (const args of [['add', 'README.md'], ['commit', '--quiet', '-m', 'first'], ['push', '--quiet', 'origin', 'HEAD:main'],
      ['remote', 'set-head', 'origin', 'main']]) run('-C', repo, ...args);
    return folder;
  })();
}

export function newRequest(overrides = {}) {
  return {
    request: {
      action: 'new', task: 'Trace the retry storm and say why.', name: 'Trace retries', kind: 'child', request_key: 'key-1',
      reply_language: 'Japanese', agent: { mode: 'auto', complexity: 'moderate' },
      workspace: { type: 'new_branch', branch: 'fix/retries' }, ...overrides,
    },
  };
}

// the screen of a Claude Code session whose account reached a limit.
export const LIMIT = "  You've hit your weekly limit - resets Friday";
// a start of high complexity, which the quota gives to Claude Code.
export const onClaude = overrides => newRequest({ agent: { mode: 'auto', complexity: 'high' }, ...overrides });
export const again = { request: { action: 'continue', request_key: 'key-1' } };
export const runs = world => world.read().log.filter(args => args[0] === 'run').length;
export const logged = (word, verb) => world => world.read().log.some(args => args[0] === word && (!verb || args[1] === verb));
export const worktreeOf = world => join(world.repo, '.claude', 'worktrees', 'fix-retries');

// a launch on Claude Code, whose account is at its limit, that stops before its pane is opened, so that `change` can
// touch its worktree first. returns the answer of the continued launch, which fails and cleans up.
export async function failAfter(world, change) {
  world.update(state => { state.mise = 'untrusted'; state.behaviour.screens = { claude: LIMIT }; });
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude());
  if (waiting.status !== 'needs_human') throw new Error(`the launch did not wait: ${JSON.stringify(waiting)}`);
  await change(waiting.worktree);
  world.update(state => { state.mise = 'trusted'; });
  return parent.call('start_session', { request: { action: 'continue', launch_id: waiting.launch_id } });
}

// what `action` writes to standard error.
export async function reported(t, action) {
  const written = [];
  const spy = t.mock.method(process.stderr, 'write', text => {
    written.push(String(text));
    return true;
  });
  try { await action(); }
  finally { spy.mock.restore(); }
  return written;
}

// whether the deployed guide's own helper takes `directory` for a started session's worktree.
export function isStartedWorktree(world, directory) {
  const guide = readFileSync(join(repositoryRoot, 'config', 'dot_agents', 'docs', 'mise-disposable-directories.md.tmpl'), 'utf8');
  const helpers = guide.split('```sh\n').map(part => part.split('```')[0]).find(part => part.includes('started_worktree() ('));
  try {
    execFileSync('/bin/bash', ['-c', `scratch=\n${helpers}\nstarted_worktree "$1"`, 'bash', directory], { env: world.env });
    return true;
  } catch { return false; }
}

export const named = (host = 'claude') => ({
  mode: 'named', host, model: host === 'claude' ? 'claude-sonnet-5-6' : 'gpt-6.2-sol', effort: 'high',
});

export async function createWorld(t, { quota = {} } = {}) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'rex-sessions-')));
  const home = join(root, 'home');
  const stubs = join(root, 'stubs');
  const file = join(root, 'world.json');
  const stateRoot = join(home, '.local', 'state', 'rex-sessions');
  const repo = join(root, 'repo');
  const children = [];
  t.after(async () => {
    for (const child of children) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ }
    }
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  });

  for (const folder of [stubs, join(home, '.claude', 'sessions'), join(home, '.agents', 'docs'), join(home, '.local', 'share', 'mise', 'shims'), join(home, '.local', 'state', 'agent-quota')]) {
    mkdirSync(folder, { recursive: true });
  }
  writeFileSync(join(home, '.agents', 'docs', 'task-models.md'), readFileSync(join(repositoryRoot, 'config', 'dot_agents', 'docs', 'task-models.md')));

  const standIns = await sharedStandIns();
  for (const name of STAND_INS) {
    await symlink(join(standIns, name), join(stubs, name));
    if (name === 'claude' || name === 'codex') await symlink(join(standIns, name), join(home, '.local', 'share', 'mise', 'shims', name));
  }
  await symlink(realGit, join(stubs, 'git'));

  const env = {
    HOME: home, PATH: [stubs, '/usr/bin', '/bin'].join(delimiter), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  const git = (directory, ...args) => execFileSync(realGit, ['-C', directory, ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

  const made = await templateRepository(env);
  const origin = join(root, 'origin.git');
  for (const name of ['origin.git', 'repo']) cpSync(join(made, name), join(root, name), { recursive: true });
  const config = join(repo, '.git', 'config');
  writeFileSync(config, readFileSync(config, 'utf8').replaceAll(join(made, 'origin.git'), origin));

  const now = Date.now();
  const account = { accountUuid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', organizationUuid: 'org', emailAddress: 'someone@example.invalid' };
  writeFileSync(join(home, '.claude.json'), JSON.stringify({ oauthAccount: account }));
  const observation = join(home, '.local', 'state', 'agent-quota',
    `claude-${createHash('sha256').update(JSON.stringify([join(home, '.claude'), account.accountUuid, account.organizationUuid])).digest('hex')}.json`);

  const world = {
    home, log: [], behaviour: {}, mise: 'trusted', nextPid: 1000, nextWindow: 10,
    sessions: [{ session_id: 'session-1', label: 'Main' }],
    windows: [{ window_id: 'window-1', session_id: 'session-1', label: 'Work' }],
    blocks: [], processes: [],
  };
  const save = value => {
    writeFileSync(`${file}.new`, JSON.stringify(value));
    renameSync(`${file}.new`, file);
  };
  const read = () => JSON.parse(readFileSync(file, 'utf8'));
  // the same lock as the stand-in rex, so that a change here is not lost.
  const update = change => {
    const unlock = lockWorld(file);
    try {
      const value = read();
      const result = change(value);
      save(value);
      return result;
    } finally { unlock(); }
  };

  function setQuota({ claude = 'usable', codex = 'usable', claudeUsed = 40, codexUsed = 40 } = {}) {
    update(value => {
      value.claudeAuth = { loggedIn: claude !== 'signed-out', authMethod: claude === 'api-key' ? 'api_key' : 'oauth', orgId: account.organizationUuid, email: account.emailAddress, planTier: 'max' };
      value.codexAccount = { account: { type: codex === 'api-key' ? 'apiKey' : 'chatgpt', planType: 'pro' } };
      value.codexLimits = {
        accountId: 'account', ordinaryUsageAllowed: codex === 'unknown' ? undefined : true,
        rateLimits: { limitId: 'codex', planType: 'pro', spendControlReached: false,
          primary: { usedPercent: codex === 'exhausted' ? 100 : codexUsed, windowDurationMins: 10080, resetsAt: Math.floor(now / 1000) + 86400 } },
      };
    });
    if (claude === 'unknown') return rm(observation, { force: true });
    writeFileSync(observation, JSON.stringify({ version: 1, observedAt: Date.now(), unknown: false, limits: [
      { kind: 'session', percentUsed: claude === 'exhausted' ? 100 : 10, resetsAt: now + 3_600_000 },
      { kind: 'weekly', percentUsed: claudeUsed, resetsAt: now + 86_400_000 },
    ] }));
  }
  save(world);
  await setQuota(quota);

  // the presence mark that the mod keeps for a Claude Code conversation.
  function mark(conversation, ageMs = 0) {
    const file = join(stateRoot, 'presence', conversation);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '');
    const at = new Date(Date.now() - ageMs);
    utimesSync(file, at, at);
  }

  // a session that is already running in a pane, with the server process below its program.
  function addSession({ host = 'claude', conversation = CALLER_CONVERSATION, cwd = repo, between = [], inPane = true, mod = true } = {}) {
    if (host === 'claude' && mod) mark(conversation);
    return update(value => {
      const shell = value.nextPid++;
      let parent = shell;
      value.processes.push({ pid: shell, ppid: 1, name: inPane ? 'zsh' : 'launchd' });
      for (const name of between) {
        value.processes.push({ pid: value.nextPid, ppid: parent, name });
        parent = value.nextPid++;
      }
      const hostPid = value.nextPid++;
      const serverPid = value.nextPid++;
      value.processes.push({ pid: hostPid, ppid: parent, name: host }, { pid: serverPid, ppid: hostPid, name: 'node' });
      const blockId = `block-${shell}`;
      if (inPane) {
        value.blocks.push({
          block_id: blockId, session_id: 'session-1', window_id: 'window-1', label: 'Caller', host, conversation,
          child: { pid: shell, name: 'zsh' }, foreground: { pid: hostPid, name: host, cwd },
          title: { owner: { pid: hostPid }, title: host === 'codex' ? `work | ${conversation}` : 'claude' }, screen: '',
        });
      }
      if (host === 'claude') writeFileSync(join(home, '.claude', 'sessions', `${hostPid}.json`), JSON.stringify({ sessionId: conversation, cwd }));
      return { host, conversation, cwd, hostPid, serverPid, blockId, shellPid: shell };
    });
  }

  // the server of the session that a launch opened in `blockId`.
  function sessionIn(blockId) {
    return update(value => {
      const entry = value.blocks.find(block => block.block_id === blockId);
      const serverPid = value.nextPid++;
      value.processes.push({ pid: serverPid, ppid: entry.child.pid, name: 'node' });
      return { host: entry.host, conversation: entry.conversation, cwd: entry.cwd, hostPid: entry.child.pid, serverPid, blockId };
    });
  }

  const codexMeta = (session, { mode = 'danger-full-access', state, turn = {}, meta = {} } = {}) => ({
    threadId: session.conversation, sessionId: session.conversation,
    'x-codex-turn-metadata': { thread_id: session.conversation, sandbox_mode: mode, ...turn },
    'codex/sandbox-state-meta': state === undefined ? { sandboxCwd: session.cwd } : state, ...meta,
  });

  function connection(input, output, session, { answer = () => ({ action: 'decline' }), capabilities = { elicitation: {} }, meta } = {}) {
    const waiting = new Map();
    const questions = [];
    let id = 0;
    const send = message => input.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    readLines(output, async line => {
      const message = JSON.parse(line);
      if (message.method === 'elicitation/create') {
        questions.push(message.params);
        const reply = await answer(message.params, questions.length);
        if (reply) send({ id: message.id, result: reply });
      } else waiting.get(message.id)?.(message);
    });
    const request = (method, params) => new Promise(resolve => {
      const requestId = ++id;
      waiting.set(requestId, resolve);
      send({ id: requestId, method, params });
    });
    const ready = request('initialize', { protocolVersion: '2025-11-25', capabilities });
    const call = async (name, args = {}) => {
      await ready;
      const callMeta = meta ?? (session.host === 'codex' ? codexMeta(session) : { 'claudecode/toolUseId': 'tool' });
      const response = await request('tools/call', { name, arguments: args, _meta: callMeta });
      return JSON.parse(response.result.content[0].text);
    };
    return { call, request, questions, ready, input };
  }

  const settings = (session, { waitMs = 250, ...options } = {}) => ({
    env: { ...env, ...options.env }, home, selfPid: session.serverPid, waitMs, callMs: options.callMs ?? 60_000, pollMs: options.pollMs ?? 20, questionTimeoutMs: options.questionTimeoutMs ?? 5000,
    readWaitMs: options.readWaitMs ?? 200, presenceGraceMs: options.presenceGraceMs ?? 100, testLaunchArgs: options.testLaunchArgs ?? {},
  });

  function connect(session, options = {}) {
    const input = new PassThrough();
    const output = new PassThrough();
    createServer({ ...settings(session, options), input, output, ...processTableOf(read) });
    t.after(() => input.end());
    return connection(input, output, session, options);
  }

  function spawnServer(session, options = {}) {
    const child = spawn(process.execPath, [join(fixtures, 'serve.mjs'), JSON.stringify({ ...settings(session, options), world: file })],
      { stdio: ['pipe', 'pipe', 'inherit'], detached: true, cwd: options.cwd });
    children.push(child);
    const client = connection(child.stdin, child.stdout, session, options);
    const kill = () => new Promise(resolve => {
      child.once('exit', resolve);
      process.kill(-child.pid, 'SIGKILL');
    });
    return { ...client, child, kill };
  }

  const launched = () => read().blocks.filter(block => block.command);

  // the text files, as the servers keep them.
  const messages = () => {
    const folder = join(stateRoot, 'messages');
    if (!existsSync(folder)) return [];
    return readdirSync(folder).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(join(folder, name), 'utf8')));
  };
  // a stand-in mod can look while the world is torn down, so a folder that just went holds nothing.
  const inbox = conversation => {
    try { return readdirSync(join(stateRoot, 'inbox', conversation)).sort(); }
    catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  };

  // stands in for the mods: takes each notice of these conversations, and returns what it took.
  function takeNotices(...conversations) {
    const taken = [];
    const timer = setInterval(() => {
      for (const conversation of conversations) {
        for (const name of inbox(conversation).filter(entry => entry.endsWith('.json'))) {
          const file = join(stateRoot, 'inbox', conversation, name);
          try {
            taken.push({ conversation, ...JSON.parse(readFileSync(file, 'utf8')) });
            rmSync(file);
          } catch { /* withdrawn meanwhile */ }
        }
      }
    }, 10);
    t.after(() => clearInterval(timer));
    return taken;
  }

  // the human moves a pane to a tab of another rex session.
  function move(blockId) {
    update(value => {
      const number = value.nextWindow++;
      value.sessions.push({ session_id: `session-${number}`, label: 'Elsewhere' });
      value.windows.push({ window_id: `window-${number}`, session_id: `session-${number}`, label: 'Moved' });
      Object.assign(value.blocks.find(block => block.block_id === blockId), { session_id: `session-${number}`, window_id: `window-${number}` });
    });
  }

  // the program of a pane exits. as rex does after an error, the block stays and names no program.
  function exit(blockId, code = 1) {
    update(value => endProgram(value, value.blocks.find(block => block.block_id === blockId), code));
  }

  // the program of a session ends with an error.
  function close(session) {
    update(value => {
      endProgram(value, value.blocks.find(block => block.block_id === session.blockId), 1);
      value.processes = value.processes.filter(entry => entry.pid !== session.hostPid);
    });
    rmSync(join(stateRoot, 'presence', session.conversation), { force: true });
  }

  // a Claude Code session goes on in another conversation. a /clear is reported by the mod, a resume is not.
  function become(session, conversation, { isCleared = false, mod = true } = {}) {
    rmSync(join(stateRoot, 'presence', session.conversation), { force: true });
    writeFileSync(join(home, '.claude', 'sessions', `${session.hostPid}.json`), JSON.stringify({ sessionId: conversation, cwd: session.cwd ?? repo }));
    if (mod) mark(conversation);
    if (isCleared) {
      mkdirSync(join(stateRoot, 'moves'), { recursive: true });
      writeFileSync(join(stateRoot, 'moves', `${conversation}.json`), JSON.stringify({ from: session.conversation, to: conversation }));
    }
    return { ...session, conversation };
  }

  async function until(condition, what = 'the condition') {
    for (let attempt = 0; attempt < 2000; attempt++) {
      const value = condition();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error(`timed out waiting for ${what}`);
  }

  const launchIdOf = pane => pane.command.at(-1).match(/launch-[0-9a-f]{16}/)[0];

  // starts, lets the opened session accept, and returns both answers.
  async function startAndAccept(parent, request) {
    const before = new Set(launched().map(block => block.block_id));
    const pending = parent.call('start_session', request);
    let early;
    pending.then(value => { early = value; });
    const pane = await until(() => {
      if (early) throw new Error(`start answered before any pane: ${JSON.stringify(early)}`);
      return launched().find(block => !before.has(block.block_id));
    }, 'a pane');
    const session = sessionIn(pane.block_id);
    const child = connect(session);
    const accepted = await child.call('accept_assignment', { launch_id: launchIdOf(pane) });
    return { answer: await pending, accepted, pane, session, child };
  }

  return {
    root, home, stubs, repo, origin, stateRoot, env, git, read, update, setQuota, mark, addSession, sessionIn, codexMeta, connect,
    spawnServer, messages, inbox, takeNotices, move, exit, close, become, launched, until, launchIdOf, startAndAccept, script, realGit,
    branches: () => git(repo, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n'),
    records: async () => {
      const folder = join(stateRoot, 'records');
      if (!existsSync(folder)) return [];
      return Promise.all((await readdir(folder)).filter(name => name.endsWith('.json')).map(async name => JSON.parse(await readFile(join(folder, name), 'utf8'))));
    },
  };
}
