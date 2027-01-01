// the tool forms, the protocol and the entry point.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { createConnection } from '../../config/dot_agents/bin/rex-sessions/protocol.mjs';
import { TOOLS, check } from '../../config/dot_agents/bin/rex-sessions/schemas.mjs';
import { createWorld, named, newRequest, skip } from './fixtures/harness.mjs';

const tool = name => TOOLS.find(entry => entry.name === name).inputSchema;
const start = value => check(tool('start_session'), value);
const workspace = value => newRequest({ workspace: value });
const agent = value => newRequest({ agent: value });
const without = (key) => {
  const { request } = newRequest();
  delete request[key];
  return { request };
};

test('each input form is accepted with its own fields alone', () => {
  for (const value of [
    newRequest(),
    newRequest({ placement: 'new_session', issue: '#204', forbid: ['commit', 'push'] }),
    agent(named('claude')),
    agent(named('codex')),
    workspace({ type: 'new_branch', branch: 'b', base: 'main', repository: '/r', worktree_parent: '/p' }),
    workspace({ type: 'existing_branch', branch: 'b', worktree_path: '/p' }),
    workspace({ type: 'directory' }),
    { request: { action: 'continue', request_key: 'key-1' } },
    { request: { action: 'continue', launch_id: 'launch-0123456789abcdef' } },
  ]) assert.equal(start(value), null, JSON.stringify(value));
});

test('a mixed, incomplete or unexpected form is refused', () => {
  for (const value of [
    {}, { request: 'new' }, { request: {} }, { request: { action: 'stop' } }, { ...newRequest(), extra: 1 },
    agent({ mode: 'auto', complexity: 'high', host: 'claude' }),
    agent({ mode: 'auto', complexity: 'high', model: 'claude-opus-5-6' }),
    agent({ mode: 'auto', complexity: 'high', effort: 'high' }),
    agent({ ...named(), complexity: 'high' }),
    agent({ mode: 'named', host: 'claude', model: 'claude-sonnet-5-6' }),
    agent({ mode: 'auto', complexity: 'ultra' }),
    { request: { action: 'continue', launch_id: 'launch-0123456789abcdef', task: 'again' } },
    { request: { action: 'continue', launch_id: 'launch-0123456789abcdef', request_key: 'key-1' } },
    { request: { action: 'continue' } },
    { request: { action: 'continue', launch_id: '../x' } },
    workspace({ type: 'existing_branch', branch: 'b', base: 'main' }),
    workspace({ type: 'new_branch', branch: 'b', worktree_parent: '/p', worktree_path: '/q' }),
    workspace({ type: 'new_branch' }),
    workspace({ type: 'directory', branch: 'b' }),
    ...['task', 'name', 'kind', 'request_key', 'reply_language', 'agent', 'workspace'].map(without),
    ...[' leading', '-flag', 'two\nlines', 'x'.repeat(61), ''].map(name => newRequest({ name })),
    ...['', 'bell\u0007', 'x'.repeat(32001)].map(task => newRequest({ task })),
    ...['a b', '-x', 'x'.repeat(65)].map(key => newRequest({ request_key: key })),
    newRequest({ issue: 'see #4' }), newRequest({ reply_language: 'a\nb' }), newRequest({ forbid: ['merge'] }),
    newRequest({ forbid: ['push', 'push'] }), newRequest({ kind: 'sibling' }), newRequest({ placement: 'pane' }),
  ]) assert.notEqual(start(value), null, JSON.stringify(value).slice(0, 200));
  assert.equal(check(tool('list_sessions'), {}), null);
  assert.equal(check(tool('list_sessions'), { include_others: true }), null);
  assert.notEqual(check(tool('list_sessions'), { include_others: 'yes' }), null);
  assert.notEqual(check(tool('accept_assignment'), { launch_id: 'launch-1' }), null);
});

test('a line holds what JSON leaves raw in a string, also the line and paragraph separators', async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const received = [];
  createConnection({ input, output, tools: [], callTool: async (name, args) => { received.push(args.text); return {}; } });
  const text = 'a\u2028b\u2029c';
  const line = `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'x', arguments: { text } } })}\n`;
  // split inside the message, and inside a character.
  const bytes = Buffer.from(line);
  const cut = bytes.indexOf('\u2028') + 1;
  input.write(bytes.subarray(0, cut));
  input.write(bytes.subarray(cut));
  await new Promise(resolve => output.once('data', resolve));
  assert.deepEqual(received, [text]);
});

test('each message form holds its own fields alone', () => {
  const send = message => check(tool('send_message'), { message });
  for (const message of [
    { type: 'note', to: 'parent', text: 'a' }, { type: 'note', to: 'launch-0123456789abcdef', text: 'a' },
    { type: 'note', to: 'peer-0123456789ab', text: 'a' }, { type: 'report', outcome: 'abandoned', text: 'a' },
    { type: 'resend', message_id: 'msg-0123456789abcdef' },
  ]) assert.equal(send(message), null, JSON.stringify(message));
  for (const message of [
    { type: 'note', to: 'parent', text: 'a', outcome: 'done' }, { type: 'note', text: 'a' }, { type: 'note', to: 'someone', text: 'a' },
    { type: 'report', outcome: 'done', text: 'a', to: 'parent' }, { type: 'report', outcome: 'fine', text: 'a' },
    { type: 'report', outcome: 'done', text: '' }, { type: 'resend', message_id: 'msg-0123456789abcdef', text: 'a' },
    { type: 'resend', message_id: '../x' }, { type: 'question', text: 'a' },
  ]) assert.notEqual(send(message), null, JSON.stringify(message));
});

test('each release form holds its own fields alone', () => {
  const release = action => check(tool('release_session'), { action });
  const target = 'launch-0123456789abcdef';
  for (const action of [
    { type: 'release', target }, { type: 'release', target: 'self', outcome: 'done', builds_on: true, resources: 'keep_branch' },
    { type: 'make_independent' },
  ]) assert.equal(release(action), null, JSON.stringify(action));
  for (const action of [
    { type: 'release' }, { type: 'release', target: 'parent' }, { type: 'release', target: '../x' }, { type: 'release', target, outcome: 'fine' },
    { type: 'release', target, builds_on: 'yes' }, { type: 'release', target, resources: ['keep_all'] }, { type: 'release', target, force: true },
    { type: 'make_independent', target }, { type: 'delete', target },
  ]) assert.notEqual(release(action), null, JSON.stringify(action));
});

test('the tool definitions stay small, with a plain object at the top', () => {
  const toolsByteBudget = 8 * 1024;
  assert.ok(Buffer.byteLength(JSON.stringify(TOOLS)) <= toolsByteBudget);
  for (const { inputSchema } of TOOLS) {
    assert.equal(inputSchema.type, 'object');
    assert.ok(!inputSchema.oneOf && !inputSchema.anyOf && !inputSchema.allOf);
  }
  assert.deepEqual(TOOLS.map(entry => entry.name), ['start_session', 'accept_assignment', 'list_sessions', 'send_message', 'read_message', 'release_session']);
  assert.deepEqual(TOOLS.filter(entry => entry.annotations.destructiveHint).map(entry => entry.name), ['release_session']);
  assert.match(TOOLS.at(-1).description, /A self-release comes last/);
  assert.match(TOOLS.at(-1).description, /deletes ignored files without asking/);
  assert.match(TOOLS.at(-1).description, /independent or needs_human/);
});

test('the protocol answers both hosts\' openings', async t => {
  const input = new PassThrough();
  const output = new PassThrough();
  createConnection({ input, output, tools: TOOLS, callTool: async () => ({ content: [] }) });
  t.after(() => input.end());
  const answers = createInterface({ input: output })[Symbol.asyncIterator]();
  const ask = async message => {
    input.write(`${typeof message === 'string' ? message : JSON.stringify({ jsonrpc: '2.0', id: 1, ...message })}\n`);
    return JSON.parse((await answers.next()).value);
  };
  assert.equal((await ask({ method: 'server/discover' })).error.code, -32601);
  for (const [requested, answered] of [['2025-06-18', '2025-06-18'], ['2025-11-25', '2025-11-25'], ['2099-01-01', '2025-11-25']]) {
    const { result } = await ask({ method: 'initialize', params: { protocolVersion: requested, capabilities: {} } });
    assert.equal(result.protocolVersion, answered);
    assert.ok(result.capabilities.tools);
  }
  assert.deepEqual((await ask({ method: 'ping' })).result, {});
  assert.equal((await ask({ method: 'tools/list' })).result.tools.length, 6);
  assert.equal((await ask('not json')).error.code, -32700);
});

test('a refused call is an error result that says why', { skip }, async t => {
  const world = await createWorld(t);
  const client = world.connect(world.addSession());
  await client.ready;
  for (const [name, reason] of [['remove_session', /there is no such tool/], ['release_session', /arguments\.action is required/], ['start_session', /arguments\.request is required/]]) {
    const { result } = await client.request('tools/call', { name, arguments: {} });
    assert.equal(result.isError, true);
    const answer = JSON.parse(result.content[0].text);
    assert.equal(answer.status, 'refused');
    assert.match(answer.reason, reason);
  }
});

test('the entry serves over standard input, and takes only its two registration arguments', { skip }, async t => {
  const world = await createWorld(t);
  const entry = join(import.meta.dirname, '..', '..', 'config', 'dot_agents', 'bin', 'rex-sessions.mjs');
  const run = (args, input = '') => spawnSync(process.execPath, [entry, ...args], { input, env: world.env, encoding: 'utf8' });
  const served = run(['--state-dir', join(world.root, 'state')], `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`);
  assert.equal(served.status, 0, served.stderr);
  assert.equal(JSON.parse(served.stdout).result.tools.length, 6);
  const relaxing = join(world.root, 'args.json');
  writeFileSync(relaxing, JSON.stringify({ claude: ['--dangerously-skip-permissions'] }));
  for (const args of [['--state-dir', 'relative'], ['--unknown'], ['--test-launch-args', relaxing], ['--test-launch-args', join(world.root, 'absent')]]) {
    assert.equal(run(args).status, 2, args.join(' '));
  }
});
