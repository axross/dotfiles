// who is calling, which pane is its own, and whether its sandbox could forge a record.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, win32 } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { ancestry, codexConversation, panesShowing, provePane, titleShows } from '../../config/dot_agents/bin/rex-sessions/identity.mjs';
import { launchStartedAt, parseCimTable, parsePsTable, processStartedAt, shimmedProgram } from '../../config/dot_agents/bin/rex-sessions/platform.mjs';
import { assertSandboxCannotWrite, writableRoots } from '../../config/dot_agents/bin/rex-sessions/sandbox.mjs';
import { otherSessions } from '../../config/dot_agents/bin/rex-sessions/others.mjs';
import { CALLER_CONVERSATION, createWorld, newRequest, skip } from './fixtures/harness.mjs';
import { OTHER } from './fixtures/messages.mjs';

const refused = async (client, pattern) => {
  const answer = await client.call('start_session', newRequest());
  assert.equal(answer.status, 'refused', JSON.stringify(answer));
  assert.match(answer.reason, pattern);
};
const accepted = async client => assert.equal((await client.call('list_sessions', {})).status, undefined);

test('a Claude Code caller is found by its processes, whatever the pane variable says', { skip }, async t => {
  const world = await createWorld(t);
  const stale = world.addSession({ conversation: OTHER });
  const caller = world.addSession({ between: ['nvim', 'bash'] });
  const client = world.connect(caller, { env: { REX_BLOCK: stale.blockId, REX_SESSION: 'session-9' } });
  const answer = await client.call('start_session', newRequest());
  assert.equal(answer.status, 'unconfirmed');
  const [record] = await world.records();
  assert.equal(record.parent.block, caller.blockId);
  assert.equal(record.parent.conversation, CALLER_CONVERSATION);
});

test('a caller that cannot be proven creates nothing', { skip }, async t => {
  const world = await createWorld(t);
  await t.test('in no pane', async () => {
    await refused(world.connect(world.addSession({ inPane: false })), /own pane is unproven/);
  });
  await t.test('below another agent session', async () => {
    for (const [host, outer] of [['claude', 'claude'], ['claude', 'codex'], ['codex', 'claude']]) {
      await refused(world.connect(world.addSession({ host, between: [outer] })), /below another agent/);
    }
  });
  await t.test('without a published Claude Code session', async () => {
    const caller = world.addSession();
    await rm(join(world.home, '.claude', 'sessions', `${caller.hostPid}.json`));
    // a key file beside it is not a source.
    await writeFile(join(world.home, '.claude', 'sessions', `${caller.hostPid}.key`), JSON.stringify({ sessionId: OTHER }));
    await refused(world.connect(caller), /publishes no session/);
  });
  await t.test('as a Codex subagent', async () => {
    const caller = world.addSession({ host: 'codex', conversation: '44444444-4444-4444-8444-444444444444' });
    for (const override of [{ turn: { thread_source: 'subagent' } }, { turn: { parent_thread_id: OTHER } }, { meta: { sessionId: OTHER } }]) {
      await refused(world.connect(caller, { meta: world.codexMeta(caller, override) }), /subagent/);
    }
  });
  await t.test('with a conversation that two panes show', async () => {
    const twin = '55555555-5555-4555-8555-555555555555';
    const caller = world.addSession({ host: 'codex', conversation: twin });
    const other = world.addSession({ host: 'codex', conversation: twin });
    world.update(state => {
      // one host process, two panes that claim it.
      const [first, second] = [caller, other].map(entry => state.blocks.find(block => block.block_id === entry.blockId));
      second.title = first.title;
      second.foreground = first.foreground;
    });
    await refused(world.connect(caller), /several panes/);
  });
  await t.test('with no conversation id from Codex', async () => {
    const caller = world.addSession({ host: 'codex', conversation: '66666666-6666-4666-8666-666666666666' });
    await refused(world.connect(caller, { meta: {} }), /no conversation id/);
  });
  assert.deepEqual(await world.records(), []);
  assert.equal(world.launched().length, 0);
});

test('a Codex caller is found by its title, also behind the shared server', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession({ host: 'codex' });
  await accepted(world.connect(caller));

  const daemonServer = args => world.update(state => {
    const daemon = state.nextPid++;
    const serverPid = state.nextPid++;
    state.processes.push({ pid: daemon, ppid: 1, name: 'codex', args }, { pid: serverPid, ppid: daemon, name: 'node' });
    return { ...caller, serverPid };
  });
  await accepted(world.connect(daemonServer('codex app-server --listen unix:// --managed-daemon')));
  await refused(world.connect(daemonServer('codex app-server --listen unix://')), /does not run it/);
});

test('a cut title still names its conversation, and only the program in the pane can set it', () => {
  const reply = (title, pid = 5) => ({ title, owner: { pid } });
  assert.ok(titleShows(reply(`task | ${CALLER_CONVERSATION}`), CALLER_CONVERSATION, [5]));
  assert.ok(titleShows(reply(`task | ${CALLER_CONVERSATION.slice(0, 29)}...`), CALLER_CONVERSATION, [5]));
  assert.ok(!titleShows(reply(`task | ${CALLER_CONVERSATION.slice(0, 20)}...`), CALLER_CONVERSATION, [5]));
  assert.ok(!titleShows(reply(`${CALLER_CONVERSATION} | task`), CALLER_CONVERSATION, [5]));
  assert.ok(!titleShows(reply(CALLER_CONVERSATION, 6), CALLER_CONVERSATION, [5]));
});

test('both process listings are read into one table', () => {
  const posix = parsePsTable('    1     0 /sbin/launchd\n  501     1 /Users/me/bin/claude\n  502   501 -zsh\n');
  assert.deepEqual(posix.get(501), { pid: 501, ppid: 1, name: 'claude' });
  assert.equal(posix.get(502).name, 'zsh');
  const windows = parseCimTable(JSON.stringify([
    { ProcessId: 7, ParentProcessId: 4, Name: 'claude.exe', ExecutablePath: null, StartedAt: null },
    { ProcessId: 8, ParentProcessId: 7, Name: 'mise.exe', ExecutablePath: 'C:\\mise\\mise.exe', StartedAt: 638_700_000_000_000_000 },
  ]));
  assert.deepEqual(windows.get(7), { pid: 7, ppid: 4, name: 'claude' });
  assert.deepEqual(windows.get(8), { pid: 8, ppid: 7, name: 'mise', path: 'C:\\mise\\mise.exe', startedAt: 638_700_000_000_000_000 });
});

test('a Codex sandbox that could write the launch records is refused', { skip }, async t => {
  const world = await createWorld(t);
  const inRepo = world.addSession({ host: 'codex' });
  const workspace = (cwd, extra = {}) => ({
    mode: 'workspace-write',
    state: { sandboxCwd: cwd, sandboxPolicy: { type: 'workspace-write', writable_roots: [], exclude_slash_tmp: true, exclude_tmpdir_env_var: true, ...extra } },
  });
  const profile = (cwd, entries, type = 'managed') => ({
    mode: 'workspace-write', state: { sandboxCwd: cwd, permissionProfile: { type, file_system: { type: 'restricted', entries } } },
  });
  const client = options => world.connect(inRepo, { meta: world.codexMeta(inRepo, options) });
  const write = path => ({ path: { type: 'path', path }, access: 'write' });

  for (const options of [
    workspace(world.repo),
    { mode: 'read-only', state: { sandboxCwd: world.repo } },
    { mode: 'danger-full-access' },
    profile(world.repo, [write(world.repo)]),
  ]) await accepted(client(options));

  const canWrite = /sandbox can write to the directory that holds the launch records/;
  const unreported = /writable folders of the sandboxed calling session are not reported/;
  for (const [options, reason] of [
    [workspace(world.home), canWrite],
    [workspace(world.repo, { writable_roots: [world.home] }), canWrite],
    [workspace(world.repo, { writable_roots: [join(world.stateRoot, 'records')] }), canWrite],
    [workspace(world.repo, { exclude_tmpdir_env_var: false }), canWrite],
    [profile(world.repo, [write(world.home)]), canWrite],
    [profile(world.repo, [{ path: { type: 'glob_pattern', pattern: '**' }, access: 'write' }]), /writable entry that cannot be checked/],
    // the data that would settle it is missing.
    [{ mode: 'workspace-write', state: { sandboxCwd: world.repo } }, unreported],
    [{ mode: 'workspace-write', state: null }, unreported],
    [{ mode: null, state: null }, /sandbox of the calling session is not reported/],
  ]) {
    const answer = await client(options).call('list_sessions', {});
    assert.equal(answer.status, 'refused', JSON.stringify(options));
    assert.match(answer.reason, reason, JSON.stringify(options));
  }
});

// no real path under /Users or the temporary folder, so only the entries themselves decide.
test('the sandbox that Codex reports is read as it is sent', { skip }, async () => {
  const repository = '/srv/work/repo';
  const state = JSON.parse((await readFile(join(import.meta.dirname, 'fixtures', 'codex-sandbox-meta.json'), 'utf8'))
    .replaceAll('@REPOSITORY_URL@', pathToFileURL(repository).href).replaceAll('@REPOSITORY@', repository));
  const meta = { threadId: CALLER_CONVERSATION, sessionId: CALLER_CONVERSATION, 'codex/sandbox-state-meta': state };
  const { sandbox } = codexConversation(meta);
  assert.equal(sandbox.cwd, repository);
  assert.deepEqual(writableRoots(sandbox).sort(), [repository, repository, '/tmp', tmpdir()].sort());
  await assertSandboxCannotWrite(sandbox, '/srv/home/.local/state/rex-sessions');
  for (const inside of [join(repository, 'state'), '/tmp/state', join(tmpdir(), 'state')]) {
    await assert.rejects(assertSandboxCannotWrite(sandbox, inside), /sandbox can write to the directory/);
  }
  assert.throws(() => codexConversation({
    ...meta, sessionId: OTHER,
    'x-codex-turn-metadata': { thread_id: CALLER_CONVERSATION, thread_source: 'subagent', parent_thread_id: OTHER },
  }), /subagent/);
});

test('turn metadata that cannot be read refuses the call, since it says whether a subagent calls', () => {
  const meta = { threadId: CALLER_CONVERSATION, sessionId: CALLER_CONVERSATION };
  for (const value of ['{ broken', '7', '[]', 7]) {
    assert.throws(() => codexConversation({ ...meta, 'x-codex-turn-metadata': value }), /turn metadata that cannot be read/, JSON.stringify(value));
  }
  for (const value of [undefined, '{}', {}]) {
    assert.equal(codexConversation({ ...meta, 'x-codex-turn-metadata': value }).conversation, CALLER_CONVERSATION);
  }
});

test('a process start time reads the same in every time zone and locale', { skip }, async () => {
  const read = env => processStartedAt(process.pid, process.platform, env);
  const times = await Promise.all([{ TZ: 'Asia/Tokyo', LANG: 'ja_JP.UTF-8' }, { TZ: 'America/New_York' }, {}].map(read));
  assert.ok(times[0]);
  assert.deepEqual(times, [times[0], times[0], times[0]]);
});

test('launch checks cannot infer a start time from an invalid pid or an unsupported platform', async () => {
  for (const pid of [0, -1, 1.5, '42', 0x80000000]) assert.equal(await launchStartedAt(pid, 'darwin'), null);
  assert.equal(await launchStartedAt(process.pid, 'linux'), null);
});

test('macOS reports a stable launch time in Unix microseconds', { skip: process.platform !== 'darwin' }, async () => {
  const time = await launchStartedAt(process.pid);
  assert.match(time, /^\d+$/);
  const milliseconds = Number(BigInt(time) / 1000n);
  assert.ok(milliseconds <= Date.now());
  assert.ok(milliseconds >= performance.timeOrigin - 60_000);
  assert.equal(await launchStartedAt(process.pid, 'darwin', { TZ: 'Asia/Tokyo' }), time);
  assert.equal(await launchStartedAt(0x7fffffff), null);
});

test('Windows launch checks keep the process FILETIME ticks', { skip: process.platform !== 'win32' }, async () => {
  const ticks = await processStartedAt(process.pid);
  assert.match(ticks, /^\d+$/);
  assert.equal(await launchStartedAt(process.pid), ticks);
});

// a Windows pane where the human typed `claude` or `codex`: a shell, mise's shim, mise.exe and the program.
function shimmed(name, { shim = `C:\\Users\\me\\AppData\\Local\\mise\\shims\\${name}.exe`, extra = [], startedAt = 4 } = {}) {
  const rows = [
    { pid: 1, ppid: 0, name: 'pwsh', startedAt: 1 }, { pid: 10, ppid: 1, name, path: shim, startedAt: 2 },
    { pid: 11, ppid: 10, name: 'mise', startedAt: 3 }, { pid: 12, ppid: 11, name, startedAt }, { pid: 13, ppid: 12, name: 'node', startedAt: 5 },
    ...extra,
  ];
  return new Map(rows.map(row => [row.pid, row]));
}

test('a shim is followed only down the exact chain that it starts, and only when there is one', () => {
  assert.equal(shimmedProgram(shimmed('claude'), 10), 12);
  assert.equal(shimmedProgram(shimmed('codex', { shim: 'c:/tools/SHIMS/Codex.exe' }), 10), 12);
  for (const [why, options] of [
    ['a program that is not in a shims folder', { shim: 'C:\\Users\\me\\.local\\bin\\claude.exe' }],
    ['a second mise below it', { extra: [{ pid: 20, ppid: 10, name: 'mise', startedAt: 6 }] }],
    ['a second program below mise', { extra: [{ pid: 20, ppid: 11, name: 'claude', startedAt: 6 }] }],
    ['a program older than mise, which reused its id', { startedAt: 2 }],
  ]) assert.equal(shimmedProgram(shimmed('claude', options), 10), null, why);
  assert.equal(shimmedProgram(shimmed('claude'), 12), null, 'the program itself');
});

// the panes and the titles as rex would give them, for the process table of a Windows machine.
const windowsRex = panes => ({
  terminalPanes: async () => Object.keys(panes).map(blockId => ({ sessionId: 's', sessionLabel: 'Main', windowId: 'w', blockId, label: '' })),
  processOf: async (session, block) => ({ child: { pid: 1 }, foreground: { pid: panes[block].foreground, name: `${panes[block].host}.exe` } }),
  titleOf: async (session, block) => ({ title: `work | ${CALLER_CONVERSATION}`, owner: { pid: panes[block].owner } }),
  windows: async () => [],
  blockIds: async () => new Set(Object.keys(panes)),
});

test('on Windows a Codex title may be set by either end of the shim chain, and by nothing else', async () => {
  const table = shimmed('codex');
  const show = (foreground, owner, platform = 'win32') => panesShowing(
    { rex: windowsRex({ b: { host: 'codex', foreground, owner } }), platform, processTable: async () => table },
    [{ sessionId: 's', blockId: 'b' }], CALLER_CONVERSATION);
  for (const [foreground, owner] of [[10, 10], [10, 12], [12, 10]]) assert.equal((await show(foreground, owner)).length, 1, `${foreground} ${owner}`);
  for (const [foreground, owner] of [[10, 11], [10, 13], [12, 13]]) assert.equal((await show(foreground, owner)).length, 0, `${foreground} ${owner}`);
  assert.equal((await show(10, 12, 'linux')).length, 0);

  // the caller's own pane is proven the same way.
  const rex = windowsRex({ b: { host: 'codex', foreground: 10, owner: 12 } });
  const caller = { host: 'codex', conversation: CALLER_CONVERSATION, chain: ancestry(table, 13), table };
  const { pane } = await provePane(caller, { rex, platform: 'win32', processTable: async () => table, processArgs: async () => '' });
  assert.equal(pane.blockId, 'b');
});

test('on Windows a typed claude is named by the session that its program behind the shim publishes', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'rex-shim-'));
  const before = process.cwd();
  t.after(async () => { process.chdir(before); await rm(folder, { recursive: true, force: true }); });
  process.chdir(folder);
  // elsewhere than on Windows a path of that form is the name of a file here.
  const configuration = process.platform === 'win32' ? folder : 'C:\\claude';
  const file = win32.join(configuration, 'sessions', '12.json');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ sessionId: OTHER }));
  const context = {
    identity: { platform: 'win32', processTable: async () => shimmed('claude'), env: { CLAUDE_CONFIG_DIR: configuration }, home: 'C:\\Users\\me' },
    tools: { rex: windowsRex({ b: { host: 'claude', foreground: 10 } }) },
    caller: { panes: [{ sessionId: 's', sessionLabel: 'Main', windowId: 'w', blockId: 'b', label: '' }] },
  };
  const [other] = await otherSessions(context, [], new Set());
  assert.equal(other.conversation, OTHER);
  assert.match(other.reference, /^peer-/);
});

test('`/tmp` of a sandbox on Windows is on the drive of the calling session, and is never left out', async () => {
  // no Windows path can be looked up here, so each one is taken as written.
  const asWritten = async path => path;
  for (const [cwd, slashTmp] of [['C:\\Users\\me\\repo', 'C:\\tmp'], ['\\\\server\\share\\repo', '\\\\server\\share\\tmp']]) {
    const special = { path: { type: 'special', value: { kind: 'slash_tmp' } }, access: 'write' };
    for (const sandbox of [
      { cwd, state: { sandboxPolicy: { type: 'workspace-write', exclude_tmpdir_env_var: true } } },
      { cwd, state: { permissionProfile: { type: 'managed', file_system: { type: 'restricted', entries: [special] } } } },
    ]) {
      assert.deepEqual(writableRoots(sandbox, 'win32'), [cwd, slashTmp]);
      await assertSandboxCannotWrite(sandbox, 'C:\\Users\\me\\AppData\\Local\\rex-sessions', 'win32', asWritten);
      for (const inside of [`${slashTmp}\\state`, slashTmp.toUpperCase()]) {
        await assert.rejects(assertSandboxCannotWrite(sandbox, inside, 'win32', asWritten), /can write to the directory/);
      }
    }
  }
});
