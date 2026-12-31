import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Refusal } from '../../config/dot_agents/bin/rex-sessions/errors.mjs';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { launchPrompt } from '../../config/dot_agents/bin/rex-sessions/launch.mjs';
import { createMessages, newMessageId } from '../../config/dot_agents/bin/rex-sessions/messages.mjs';
import { closePane, hasEnded, isOpenAnywhere, isOpenElsewhere, isStillRunning, launchCommandDigest, mayHavePane, observePane } from '../../config/dot_agents/bin/rex-sessions/occupant.mjs';
import { parseCimTable, parsePsTable, processTable } from '../../config/dot_agents/bin/rex-sessions/platform.mjs';
import { readPull } from '../../config/dot_agents/bin/rex-sessions/pulls.mjs';
import { ROWS, createAsker } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { KEEP, REMOVE_ALL, directoryEntries, lossDetails } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { createRex } from '../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { MESSAGES, createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { decide } from '../../config/dot_agents/bin/rex-sessions/table.mjs';
import { LIMIT, again, choose, createWorld, logged, named, newRequest, skip } from './fixtures/harness.mjs';
import { processTableOf } from './fixtures/world-table.mjs';

function updateBlock(world, id, change) {
  return world.update(state => change(state.blocks.find(block => block.block_id === id), state));
}

async function paneFixture(t, { isAccepted = true, host = 'codex' } = {}) {
  const world = await createWorld(t);
  const { env, home, stubs, read } = world;
  const parentSession = world.addSession();
  const childSession = world.addSession({ host, conversation: '33333333-3333-4333-8333-333333333333' });
  const block = childSession.blockId;
  const pane = updateBlock(world, block, (entry, state) => {
    // a launch starts the host directly, without the shell of an ordinary caller.
    state.processes = state.processes.filter(item => item.pid !== entry.child.pid);
    state.processes.find(item => item.pid === childSession.hostPid).ppid = 1;
    entry.child = { pid: childSession.hostPid, name: childSession.host };
    return { session: entry.session_id, window: entry.window_id, block, child_pid: entry.child.pid, child_started: '100' };
  });
  const record = {
    launch_id: 'launch-0123456789abcdef', choice: { host }, pane,
    child: isAccepted ? { host: childSession.host, conversation: childSession.conversation } : null,
  };
  pane.command_digest = launchCommandDigest([host, launchPrompt(record.launch_id)], process.platform);
  const context = {
    store: { root: world.stateRoot },
    caller: { pane: parentSession },
    identity: {
      env, home, platform: process.platform, ...processTableOf(read), launchStartedAt: async () => '100',
      processArgs: async () => `${host} ${launchPrompt(record.launch_id)}`,
    },
    tools: { rex: createRex({ executable: join(stubs, 'rex'), env, cwd: home }) },
  };
  return { world, parentSession, childSession, record, context };
}

async function pullFixture(t) {
  const world = await createWorld(t);
  const { env, home, stubs, realGit, repo } = world;
  const branch = 'fix/retries';
  const base = world.git(repo, 'rev-parse', 'HEAD');
  writeFileSync(join(home, '.gitconfig'), '[protocol "https"]\n\tallow = never\n');
  world.git(repo, 'remote', 'set-url', 'origin', 'https://github.com/acme/widgets.git');
  const git = createGit({ executable: realGit, env, emptyHooks: join(world.root, 'no-hooks') });
  const repository = await git.open(repo);
  const tools = { env, home, find: async name => join(stubs, name) };
  const pulls = (...list) => {
    world.update(state => { state.pulls = list.map(pull => ({ branch, ...pull })); });
  };
  return { world, branch, base, repository, tools, pulls };
}

const merged = { state: 'merged' };
const open = { state: 'open' };
const closed = { state: 'closed' };
const facts = { outcome: 'done', lookup: 'read', pull: merged, isClean: true, isTipQualified: true };
const row = overrides => decide({ ...facts, ...overrides });
const does = ({ row: number, isTreeRemoved, isBranchRemoved, ask }) => ask ? [number, 'ask'] : [number, isTreeRemoved, isBranchRemoved];

test('row 1: an open change that builds on the branch keeps the worktree and the branch, whatever the report', () => {
  for (const outcome of ['merged', 'closed', 'done', 'failed', 'abandoned']) assert.deepEqual(does(row({ outcome, isBuiltOn: true })), [1, false, false]);
});

test('row 2: a failed or abandoned report asks, whatever the state', () => {
  for (const outcome of ['failed', 'abandoned']) {
    for (const overrides of [{ pull: merged }, { pull: open }, { pull: null }, { lookup: 'unknown', pull: null }]) {
      assert.deepEqual(does(row({ outcome, ...overrides })), [2, 'ask']);
    }
  }
});

test('row 3: a state that cannot be read, or several pull requests, needs the human\'s state', () => {
  assert.deepEqual(row({ lookup: 'unknown', pull: null }), { row: 3 });
});

test('with no hosting remote there is no pull request, so the branch goes to row 6', () => {
  for (const outcome of ['merged', 'closed', 'done']) assert.deepEqual(does(row({ outcome, lookup: 'none', pull: null })), [6, true, false]);
});

test('row 4: each contradiction between the report and the state keeps the pane and asks', () => {
  const cases = [['merged', null], ['closed', null], ['merged', open], ['closed', open], ['done', open], ['merged', closed]];
  for (const [outcome, pull] of cases) {
    const decided = row({ outcome, pull });
    assert.deepEqual([decided.row, decided.isPaneKept, Boolean(decided.ask)], [4, true, true], `${outcome} ${pull?.state}`);
  }
});

test('row 5: a closed report on a merged pull request asks', () => {
  assert.deepEqual(does(row({ outcome: 'closed' })), [5, 'ask']);
});

test('row 6: without a pull request, a clean worktree goes and the branch stays, and a dirty one is asked about', () => {
  assert.deepEqual(does(row({ pull: null })), [6, true, false]);
  assert.deepEqual(does(row({ pull: null, isClean: false })), [6, 'ask']);
});

test('row 7: merged, with a tip that qualifies and a clean worktree, removes both', () => {
  for (const outcome of ['merged', 'done']) assert.deepEqual(does(row({ outcome })), [7, true, true]);
});

test('row 8: merged with a tip that does not qualify or a dirty worktree, or closed without merging, asks', () => {
  for (const overrides of [{ isTipQualified: false }, { isClean: false }, { outcome: 'closed', pull: closed }, { outcome: 'done', pull: closed }]) {
    assert.deepEqual(does(row(overrides)), [8, 'ask'], JSON.stringify(overrides));
  }
});

test('a launch interrupted during creation may have an unrecorded pane until its absence is confirmed', async () => {
  for (const stage of ['creating', 'pane_unknown']) {
    const record = { stage };
    assert.equal(mayHavePane(record), true);
    assert.deepEqual(await observePane({}, record), { state: 'unrecorded' });
    record.release = { pane_gone: true };
    assert.equal(mayHavePane(record), false);
    assert.deepEqual(await observePane({}, record), { state: 'none' });
  }
  assert.equal(mayHavePane({ stage: 'accepted' }), false);
});

test('a retry remembers a move before acceptance even after updating the pane location', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const request = newRequest({ agent: named('claude') });
  assert.equal((await parent.call('start_session', request)).status, 'unconfirmed');
  const [original] = world.launched();
  world.move(original.block_id);
  const [moved] = world.launched();
  assert.equal((await parent.call('start_session', again)).status, 'unconfirmed');
  const [record] = await world.records();
  assert.equal(record.pane.session, moved.session_id);
  assert.equal(record.pane.window, moved.window_id);
  assert.equal(record.pane.moved, true);
});

test('a failed launch keeps its pane when the program changed or the original pid is unknown', { skip }, async t => {
  for (const isPidMissing of [false, true]) {
    const world = await createWorld(t);
    const parent = world.connect(world.addSession());
    const request = newRequest({ agent: named('claude') });
    assert.equal((await parent.call('start_session', request)).status, 'unconfirmed');
    const [record] = await world.records();
    const [pane] = world.launched();
    assert.equal(record.pane.child_pid, pane.child.pid);
    if (isPidMissing) {
      const store = createStore({ root: world.stateRoot, env: world.env });
      await store.update(record.launch_id, current => { current.pane.child_pid = null; });
    }
    updateBlock(world, pane.block_id, (block, state) => {
      if (!isPidMissing) {
        block.child.name = block.foreground.name = 'zsh';
        state.processes.find(entry => entry.pid === block.child.pid).name = 'zsh';
      }
      block.screen = LIMIT;
    });
    const answer = await parent.call('start_session', again);
    assert.equal(answer.status, isPidMissing ? 'unconfirmed' : 'failed');
    if (!isPidMissing) assert.match(answer.kept[0], /pane/);
    assert.equal(logged('block', 'close')(world), false);
    assert.equal(world.launched()[0].block_id, pane.block_id);
    assert.ok(existsSync(record.place.path));
  }
});

test('a moved pane still shows its conversation until the same Codex process opens another one', { skip }, async t => {
  const { world, parentSession, childSession, context, record } = await paneFixture(t);
  const observe = () => observePane(context, record);
  const original = await observe();
  assert.equal(original.state, 'ours');
  assert.equal(original.isMoved, false);
  world.move(childSession.blockId);
  const moved = await observe();
  assert.equal(moved.state, 'ours');
  assert.equal(moved.isMoved, true);
  updateBlock(world, childSession.blockId, pane => {
    pane.title.title = `work | ${parentSession.conversation}`;
  });
  assert.equal((await observe()).state, 'foreign');
  assert.equal(await closePane(context, record, moved), false);
  assert.equal(logged('block', 'close')(world), false);
});

test('a different process in the recorded pane cannot stand in for an unaccepted launch', { skip }, async t => {
  const { world, childSession, context, record } = await paneFixture(t, { isAccepted: false });
  const observe = () => observePane(context, record);
  assert.equal((await observe()).state, 'ours');
  updateBlock(world, childSession.blockId, (pane, state) => {
    pane.child.pid = state.nextPid++;
  });
  assert.equal((await observe()).state, 'foreign');
});

test('an unaccepted launch needs a matching program and start time even with the same pid', { skip }, async t => {
  const { world, context, record } = await paneFixture(t, { isAccepted: false });
  const state = async () => (await observePane(context, record)).state;
  assert.equal(await state(), 'ours');
  for (const started of ['101', null]) {
    context.identity.launchStartedAt = async () => started;
    assert.equal(await state(), 'foreign');
  }
  context.identity.launchStartedAt = async () => '100';
  for (const key of ['child_started', 'command_digest']) {
    const pane = { ...record.pane, [key]: undefined };
    assert.equal((await observePane(context, { ...record, pane })).state, 'foreign');
  }
  updateBlock(world, record.pane.block, pane => {
    pane.child.name = 'zsh';
  });
  assert.equal(await state(), 'foreign');
});

test('an unaccepted launch needs its own prompt even with the same program, pid and start time', { skip }, async t => {
  const { context, record } = await paneFixture(t, { isAccepted: false });
  const observe = () => observePane(context, record);
  assert.equal((await observe()).state, 'ours');
  for (const args of ['', `codex ${launchPrompt('launch-fedcba9876543210')}`]) {
    context.identity.processArgs = async () => args;
    assert.equal((await observe()).state, 'foreign');
  }
});

test('a replacement during the last process probe keeps the block open', { skip }, async t => {
  const { world, context, record } = await paneFixture(t, { isAccepted: false });
  const seen = await observePane(context, record);
  assert.equal(seen.state, 'ours');
  context.identity.processArgs = async () => {
    updateBlock(world, record.pane.block, (block, state) => { block.child.pid = state.nextPid++; });
    return `codex ${launchPrompt(record.launch_id)}`;
  };
  assert.equal(await closePane(context, record, seen), false);
  assert.equal(logged('block', 'close')(world), false);
});

test('missing foreground and title owner pids do not identify a Codex pane', { skip }, async t => {
  const { world, context, record } = await paneFixture(t);
  updateBlock(world, record.pane.block, pane => {
    delete pane.foreground.pid;
    delete pane.title.owner.pid;
  });
  assert.equal((await observePane(context, record)).state, 'foreign');
});

test('Codex work and approval screens both mark the pane busy', { skip }, async t => {
  const { world, context, record } = await paneFixture(t);
  assert.equal((await observePane(context, record)).isBusy, false);
  for (const screen of ['• Working (14s • esc to interrupt)', 'Enter to confirm · Esc to cancel']) {
    updateBlock(world, record.pane.block, pane => { pane.screen = screen; });
    assert.equal((await observePane(context, record)).isBusy, true);
  }
});

test('a matching Claude child with a shell in the foreground is foreign', { skip }, async t => {
  const { world, context, record } = await paneFixture(t, { host: 'claude' });
  const file = join(world.home, '.claude', 'sessions', `${record.pane.child_pid}.json`);
  const session = JSON.parse(readFileSync(file, 'utf8'));
  for (const status of ['idle', 'shell', 'busy']) {
    writeFileSync(file, JSON.stringify({ ...session, status }));
    const seen = await observePane(context, record);
    assert.equal(seen.state, 'ours');
    assert.equal(seen.isBusy, status === 'busy');
    assert.equal(seen.hasBackgroundCommand, status === 'shell');
  }
  updateBlock(world, record.pane.block, (pane, value) => {
    const shell = { pid: value.nextPid++, name: 'zsh', ppid: pane.child.pid };
    value.processes.push(shell);
    pane.foreground = shell;
  });
  assert.equal((await observePane(context, record)).state, 'foreign');
});

test('a shell in the foreground can hide a running Codex conversation', { skip }, async t => {
  const { world, context, record } = await paneFixture(t);
  const check = () => isOpenAnywhere(context, 'codex', [record.child.conversation]);
  assert.equal(await check(), true);
  updateBlock(world, record.pane.block, (pane, value) => {
    const shell = { pid: value.nextPid++, name: 'zsh', ppid: 1 };
    value.processes.push(shell);
    value.processes.find(entry => entry.pid === pane.child.pid).ppid = shell.pid;
    pane.child = { pid: shell.pid, name: shell.name };
    pane.foreground = pane.child;
    pane.title = { title: 'shell', owner: { pid: shell.pid } };
  });
  await assert.rejects(check, Refusal);
});

test('a second Codex pane showing the same conversation counts as open elsewhere', { skip }, async t => {
  const { world, context, record } = await paneFixture(t);
  const seen = await observePane(context, record);
  assert.equal(await isOpenElsewhere(context, record, seen), false);
  world.addSession(record.child);
  assert.equal(await isOpenElsewhere(context, record, seen), true);
});

test('an unrelated Codex title needs a valid conversation prefix even when shortened', { skip }, async t => {
  const { world, context, record } = await paneFixture(t);
  const seen = await observePane(context, record);
  const other = world.addSession({ host: 'codex', conversation: '44444444-4444-4444-8444-444444444444' });
  const setTitle = title => updateBlock(world, other.blockId, pane => {
    pane.title.title = `work | ${title}...`;
  });
  setTitle(other.conversation.slice(0, 29));
  assert.equal(await isOpenElsewhere(context, record, seen), false);
  setTitle('x'.repeat(29));
  await assert.rejects(() => isOpenElsewhere(context, record, seen), Refusal);
});

test('a release requires full, distinct block ids even when the caller is listed', { skip }, async t => {
  const { world, context, record } = await paneFixture(t);
  const caller = 'block:11111111-1111-4111-8111-111111111111';
  const child = 'block:33333333-3333-4333-8333-333333333333';
  const list = () => context.tools.rex.blockIds({ requireFullIds: true });
  world.update(state => {
    state.blocks[0].block_id = caller;
    state.blocks[1].block_id = child;
  });
  assert.deepEqual(await list(), new Set([caller, child]));
  for (const id of [caller, 'block:33333333', 'block:invalid']) {
    world.update(state => { state.blocks[1].block_id = id; });
    await assert.rejects(list, Refusal);
  }
  world.update(state => { state.blocks[1].block_id = child; });
  record.pane.block = child;
  const seen = await observePane(context, record);
  context.caller.pane.blockId = child;
  assert.equal(await closePane(context, record, seen), false);
  assert.equal(logged('block', 'close')(world), false);
  context.caller.pane.blockId = caller;
  assert.equal(await closePane(context, record, seen), true);
  assert.deepEqual(await list(), new Set([caller]));
});

test('a terminal listing missing the caller cannot prove a Codex conversation gone', { skip }, async t => {
  const { world, context, parentSession } = await paneFixture(t);
  const check = () => isOpenAnywhere(context, 'codex', [parentSession.conversation]);
  assert.equal(await check(), false);
  updateBlock(world, parentSession.blockId, caller => {
    caller.creator = 'other';
  });
  await assert.rejects(check, Refusal);
});

test('Claude Desktop does not hide a running Claude Code session or block its pane checks', { skip }, async t => {
  const { world, context, record } = await paneFixture(t, { host: 'claude' });
  const table = await context.identity.processTable();
  const desktop = parsePsTable('9000 1 Claude').get(9000);
  desktop.path = '/Applications/Claude.app/Contents/MacOS/Claude';
  table.set(desktop.pid, desktop);
  context.identity.platform = 'darwin';
  context.identity.processTable = async () => table;
  const check = () => isOpenAnywhere(context, 'claude', [record.child.conversation]);
  assert.equal(await check(), true);
  const seen = await observePane(context, record);
  assert.equal(seen.state, 'ours');
  assert.equal(await isOpenElsewhere(context, record, seen), false);
  unlinkSync(join(world.home, '.claude', 'sessions', `${record.pane.child_pid}.json`));
  await assert.rejects(check, Refusal);
});

test('macOS looks up all possible Desktop executables in one call', async () => {
  const path = '/Applications/Claude.app/Contents/MacOS/Claude';
  const commands = [];
  const table = await processTable('darwin', {}, async (file, args) => {
    commands.push([file, ...args]);
    if (file === '/bin/ps') return '42 1 Claude\n43 1 claude\n44 1 zsh\n45 1 Claude\n46 1 Claude\n';
    return JSON.stringify([['42', path], ['45', null], ['46', '/tmp/Claude']]);
  });
  assert.equal(commands.length, 2);
  assert.deepEqual(commands[0], ['/bin/ps', '-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'ucomm=']);
  assert.deepEqual(commands[1].slice(-3), ['42', '45', '46']);
  assert.equal(table.get(42).path, path);
  for (const pid of [43, 44, 45, 46]) assert.equal(table.get(pid).path, undefined);
  const withoutCandidates = [];
  await processTable('darwin', {}, async file => {
    withoutCandidates.push(file);
    return '43 1 claude\n44 1 zsh\n';
  });
  assert.deepEqual(withoutCandidates, ['/bin/ps']);
});

test('macOS keeps Desktop candidates unidentified when the executable lookup fails or is ambiguous', async () => {
  const path = '/Applications/Claude.app/Contents/MacOS/Claude';
  const desktop = ['42', path];
  const replies = [
    null, 'malformed', JSON.stringify([desktop]), JSON.stringify([desktop, desktop]),
    JSON.stringify([desktop, ['47', path]]), JSON.stringify([desktop, ['45', path, path]]),
  ];
  for (const reply of replies) {
    const table = await processTable('darwin', {}, async file => {
      if (file === '/bin/ps') return '42 1 Claude\n45 1 Claude\n';
      if (reply === null) throw new Error('process gone');
      return reply;
    });
    for (const pid of [42, 45]) assert.equal(table.get(pid).path, undefined);
  }
});

test('only the exact Desktop executable can lack a Claude Code session file', async () => {
  const mac = '/Applications/Claude.app/Contents/MacOS/Claude';
  const windows = 'C:\\Program Files\\WindowsApps\\Claude_1.15962.1.0_x64__pzs8sxrjxfjjc\\app\\claude.exe';
  const check = (platform, table) => isOpenAnywhere({
    identity: { platform, home: 'test-home', env: { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' }, processTable: async () => table },
  }, 'claude', []);
  const posix = parsePsTable('42 1 Claude');
  const desktop = posix.get(42);
  desktop.path = mac;
  assert.equal(await check('darwin', posix), false);
  for (const path of [undefined, '/tmp/Claude', mac.replace('MacOS', 'Resources')]) {
    desktop.path = path;
    await assert.rejects(() => check('darwin', posix), Refusal);
  }
  const cli = parsePsTable('42 1 claude');
  cli.get(42).path = mac;
  await assert.rejects(() => check('darwin', cli), Refusal);
  const cim = ExecutablePath => parseCimTable(JSON.stringify({ ProcessId: 42, ParentProcessId: 1, Name: 'claude.exe', ExecutablePath }));
  assert.equal(await check('win32', cim(windows)), false);
  const legacy = 'C:\\Users\\me\\AppData\\Local\\AnthropicClaude\\app-1.2.3\\Claude.exe';
  assert.equal(await check('win32', cim(legacy)), false);
  for (const path of [null, windows.replace('app', 'app\\resources'), windows.replace('pzs8sxrjxfjjc', 'other'),
    legacy.replace('Claude.exe', 'resources\\claude.exe'), legacy.replace('me', 'other')]) {
    await assert.rejects(() => check('win32', cim(path)), Refusal);
  }
});

test('a live Claude process without a session file cannot prove a conversation gone', { skip }, async t => {
  const { world, context, parentSession } = await paneFixture(t);
  const check = () => isOpenAnywhere(context, 'claude', [parentSession.conversation]);
  assert.equal(await check(), true);
  unlinkSync(join(world.home, '.claude', 'sessions', `${parentSession.hostPid}.json`));
  await assert.rejects(check, Refusal);
});

test('a live pid proves reuse only with two different known start times', async () => {
  const process = { pid: 42, started: '100' };
  const identity = { processTable: async () => new Map([[process.pid, process]]) };
  for (const [time, expected] of [['100', true], ['101', false], [null, true]]) {
    identity.launchStartedAt = async pid => {
      assert.equal(pid, process.pid);
      return time;
    };
    assert.equal(await isStillRunning({ identity }, process), expected);
  }
  assert.equal(await isStillRunning({ identity }, { pid: process.pid }), true);
  identity.processTable = async () => new Map();
  assert.equal(await isStillRunning({ identity }, process), false);
  assert.equal(await hasEnded({ identity }, process.pid), true);
});

test('a loss question shows a long path in full or refuses the whole list', () => {
  const title = 'Remove the worktree?';
  const name = 'src/'.repeat(24) + 'draft.txt';
  // the title, host instructions, loss heading, count and end marker take five rows.
  const files = Array.from({ length: ROWS - 5 }, (_, index) => ({ kind: 'file', name: `file-${index}` }));
  for (const host of ['codex', 'claude']) {
    assert.ok(lossDetails(host, title, [], [{ kind: 'file', name }]).includes(`file: ${name}`));
    const details = lossDetails(host, title, [], files);
    assert.deepEqual(details.slice(-files.length), files.map(file => `file: ${file.name}`));
    assert.throws(() => lossDetails(host, title, [], [...files, { kind: 'file', name: 'extra' }]), Refusal);
    for (const unsafe of ['', 'draft\n.txt', 'draft\u202e.txt', '(end of the question)']) {
      assert.throws(() => lossDetails(host, title, [], [{ kind: 'file', name: unsafe }]), Refusal);
    }
  }
});

test('a directory loss question counts and names every entry', { skip }, async t => {
  const world = await createWorld(t);
  const path = join(realpathSync(world.root), 'private-work');
  mkdirSync(join(path, 'sub'), { recursive: true });
  writeFileSync(join(path, 'notes.txt'), 'notes');
  writeFileSync(join(path, 'sub', 'draft.txt'), 'draft');
  const { dev, ino } = statSync(path, { bigint: true });
  const { things: entries } = await directoryEntries({ path, real: path, device: String(dev), inode: String(ino), made: { folder: true } });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(lossDetails('codex', 'Remove the directory?', [], entries), [
    'Would be lost:', '- 2 files in the directory', 'file: notes.txt', 'file: sub/draft.txt',
  ]);
});

test('only an explicit removal choice authorizes the named loss, even on a retry', async () => {
  const title = 'Remove the worktree?';
  const details = lossDetails('codex', title, [], [{ kind: 'file', name: 'draft.txt' }]);
  const question = { title, details, choices: [KEEP, REMOVE_ALL], safe: KEEP, unanswered: null };
  const connection = { clientCapabilities: { elicitation: {} } };
  const ask = createAsker(connection, { host: 'codex' });
  for (const reply of [
    { action: 'decline', content: { choice: REMOVE_ALL } }, { action: 'cancel' }, { action: 'accept', content: {} }, choose('yes'),
  ]) {
    connection.request = async () => reply;
    assert.equal(await ask(question), null);
  }
  connection.request = async () => { throw new Error('expired'); };
  assert.equal(await ask(question), null);
  connection.request = async () => choose(KEEP);
  assert.equal(await ask(question), KEEP);
  connection.request = async (method, { message, requestedSchema }) => {
    assert.equal(method, 'elicitation/create');
    assert.match(message, /file: draft\.txt/);
    assert.deepEqual(requestedSchema.required, ['choice']);
    assert.equal(requestedSchema.properties.choice.default, KEEP);
    return choose(REMOVE_ALL);
  };
  assert.equal(await ask({ ...question, signal: AbortSignal.abort() }), null);
  assert.equal(await ask(question), REMOVE_ALL);
  connection.clientCapabilities = {};
  assert.equal(await ask(question), null);
});

test('an explicit pull request state carries its head, and a declined question carries neither', async () => {
  const question = {
    title: 'What is the state of the pull request?', details: [], choices: ['unknown', 'merged'], safe: 'unknown',
    unanswered: null, field: { name: 'head', title: 'Head commit id' },
  };
  const connection = { clientCapabilities: { elicitation: {} }, request: async () => ({ action: 'decline' }) };
  const ask = createAsker(connection, { host: 'claude' });
  assert.equal(await ask(question), null);
  const head = 'a'.repeat(40);
  connection.request = async () => ({ action: 'accept', content: { choice: 'merged', head } });
  assert.deepEqual(await ask(question), { choice: 'merged', head });
});

test('a second pull request lookup sees a newly ambiguous branch', { skip }, async t => {
  const { branch, base, repository, tools, pulls } = await pullFixture(t);
  const lookup = () => readPull(repository, branch, tools);
  const pull = { state: 'MERGED', head: base };
  pulls(pull);
  assert.deepEqual(await lookup(), { lookup: 'read', pull: { state: 'merged', head: base } });
  const unrelated = { ...pull, owner: 'unrelated' };
  for (const list of [[unrelated], [pull, unrelated]]) {
    pulls(...list);
    const result = await lookup();
    assert.equal(result.lookup, 'unknown');
    assert.equal(result.pull, null);
  }
  pulls(pull, { ...pull, state: 'OPEN' });
  const { candidates, ...result } = await lookup();
  assert.deepEqual(result, { lookup: 'unknown', pull: null, why: 'several pull requests share the branch' });
  assert.deepEqual(candidates[0].list.map(item => item.state), ['MERGED', 'OPEN']);
});

test('gh lists up to eight repositories concurrently and keeps every result in remote order', { skip }, async t => {
  const { world, branch, repository, tools } = await pullFixture(t);
  world.git(world.repo, 'remote', 'set-url', '--push', 'origin', 'https://github.com/fork/widgets.git');
  world.git(world.repo, 'remote', 'add', 'upstream', 'https://github.com/upstream/widgets.git');
  const extra = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'];
  for (const name of extra) world.git(world.repo, 'remote', 'add', name, `https://github.com/${name}/widgets.git`);
  await world.script(await tools.find('gh'), `case "$4" in
    github.com/acme/widgets)
      touch origin-started || exit 1
      while [ ! -e release-origin ]; do /bin/sleep 0.01; done
      exit 1 ;;
    github.com/fork/widgets) touch fork-started && printf '%s' invalid ;;
    github.com/upstream/widgets) touch upstream-started && printf '%s' '[]' ;;
    github.com/v6/widgets) test -e release-origin && printf '%s' '[]' ;;
    github.com/v[1-5]/widgets) touch "$(basename "$(dirname "$4")")-started" && printf '%s' '[]' ;;
    *) exit 1 ;;
  esac`);
  const lookup = readPull(repository, branch, tools);
  let result;
  try {
    await world.until(() => ['origin', 'fork', 'upstream', ...extra.slice(0, 5)].every(name => existsSync(join(tools.home, `${name}-started`))),
      'the first eight gh listings to start while origin is held');
  } finally {
    writeFileSync(join(tools.home, 'release-origin'), '');
    result = await lookup;
  }
  assert.deepEqual(result, {
    lookup: 'unknown', pull: null, why: 'gh could not list the pull requests',
    candidates: [
      { repository: 'acme/widgets', failure: 'gh could not list the pull requests' },
      { repository: 'fork/widgets', failure: 'gh returned invalid data' },
      { repository: 'upstream/widgets', list: [] },
      ...extra.map(name => ({ repository: `${name}/widgets`, list: [] })),
    ],
  });
});

test('the push owner counts on the fetch repository', { skip }, async t => {
  const { world, branch, base, repository, tools, pulls } = await pullFixture(t);
  world.git(world.repo, 'remote', 'set-url', '--push', 'origin', 'https://github.com/fork/widgets.git');
  const pull = { state: 'OPEN', head: base, repository: 'acme/widgets' };
  pulls({ ...pull, owner: 'fork' });
  assert.deepEqual(await readPull(repository, branch, tools), { lookup: 'read', pull: { state: 'open', head: base } });
});

test('a pull with no head owner leaves the branch state unknown', { skip }, async t => {
  const { world, branch, base, repository, tools } = await pullFixture(t);
  const response = [{ number: 1, state: 'MERGED', headRefOid: base }];
  await world.script(await tools.find('gh'), `printf '%s' '${JSON.stringify(response)}'`);
  const result = await readPull(repository, branch, tools);
  assert.equal(result.lookup, 'unknown');
  assert.equal(result.pull, null);
});

test('release removes only its own temporary message files and refuses unreadable ones', { skip }, async t => {
  const world = await createWorld(t);
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  const messages = createMessages({ store });
  const parties = { version: 1, from: world.addSession(), to: world.addSession(), created_at: Date.now() };
  const first = { ...parties, message_id: newMessageId(), launch_id: 'launch-0000000000000001', text: 'first' };
  const second = { ...parties, message_id: newMessageId(), launch_id: 'launch-0000000000000002', text: 'second' };
  const temp = message => join(world.stateRoot, MESSAGES, `${message.message_id}.json.0123456789ab.tmp`);
  writeFileSync(temp(first), '{');
  writeFileSync(temp(second), JSON.stringify(second));
  await assert.rejects(() => messages.removeLaunch(first.launch_id), Refusal);
  writeFileSync(temp(first), JSON.stringify(first));
  await messages.removeLaunch(first.launch_id);
  assert.equal(existsSync(temp(first)), false);
  assert.deepEqual(JSON.parse(readFileSync(temp(second), 'utf8')), second);
});

test('discarding the texts of one launch leaves the other launch readable', { skip }, async t => {
  const world = await createWorld(t);
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  const messages = createMessages({ store });
  const first = { version: 1, message_id: newMessageId(), launch_id: 'launch-0000000000000001',
    from: world.addSession(), to: world.addSession(), text: 'first', created_at: Date.now() };
  const second = { ...first, message_id: newMessageId(), launch_id: 'launch-0000000000000002', text: 'second' };
  await messages.write(first);
  await messages.write(second);
  const file = join(world.stateRoot, MESSAGES, `${first.message_id}.json`);
  writeFileSync(file, '{');
  await assert.rejects(() => messages.removeLaunch(first.launch_id), Refusal);
  await messages.write(first);
  await messages.removeLaunch(first.launch_id);
  await messages.removeLaunch(first.launch_id);
  assert.equal(await messages.read(first.message_id), null);
  assert.equal((await messages.read(second.message_id)).text, 'second');
});
