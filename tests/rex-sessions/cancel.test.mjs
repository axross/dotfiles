// a cancelled call, and one whose input closed, starts nothing further and sends no notice.
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import test, { describe } from 'node:test';
import { deliver } from '../../config/dot_agents/bin/rex-sessions/messaging.mjs';
import { createConnection } from '../../config/dot_agents/bin/rex-sessions/protocol.mjs';
import { createAsker } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { createStore, sleep } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { createWorld, named, newRequest, skip, YES, LIMIT, again } from './fixtures/harness.mjs';
import { family, note } from './fixtures/messages.mjs';

// the stand-in `name` waits at a call whose arguments hold `word`, until the test lets it go on.
async function gate(world, name, word, folder = world.stubs) {
  const stub = join(folder, name);
  const reached = join(world.root, `${name}-reached`);
  const go = join(world.root, `${name}-go`);
  let real = world.realGit;
  if (name === 'git') await rm(stub);
  else await rename(stub, real = `${stub}.stand-in`);
  await world.script(stub, `case " $* " in *" ${word} "*) : > '${reached}'; while [ ! -e '${go}' ]; do /bin/sleep 0.01; done ;; esac\nexec '${real}' "$@"`);
  return { reached: () => world.until(() => existsSync(reached), `${name} ${word}`), open: () => writeFileSync(go, '') };
}

// cancels the request `requestId` of a client, as its host does, and waits for the server to have read that.
async function cancel(client, requestId) {
  client.input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId } })}\n`);
  await sleep(50);
}

// the one launch record, once no call drives it any more.
async function settled(world) {
  const store = createStore({ root: world.stateRoot });
  const [{ launch_id: id }] = await store.list();
  while (await store.isLocked(`drive:${id}`)) await sleep(10);
  return store.read(id);
}

const listedState = async client => (await client.call('list_sessions', {})).children[0].state;
// the first call of a client, which `initialize` leaves the second request.
const FIRST_CALL = 2;

async function starting(t, { request = newRequest({ agent: named('claude') }), options } = {}) {
  const world = await createWorld(t);
  const session = world.addSession();
  // no wait for an acceptance that no test gives, which keeps the stand-ins few.
  const client = world.connect(session, { waitMs: 0, ...options });
  return { world, session, client, start: () => { client.call('start_session', request); } };
}

describe('a cancelled start', { concurrency: true, skip }, () => {
  for (const [when, name, word, stage, isClosed] of [
    ['during the fetch', 'git', 'fetch', 'ready'],
    ['just before the pane', 'mise', 'trust', 'ready'],
    ['by an input that closed', 'git', 'fetch', 'ready', true],
  ]) test(`${when} opens no pane and can be continued`, async t => {
    const { world, session, client, start } = await starting(t);
    const held = await gate(world, name, word);
    start();
    await held.reached();
    if (isClosed) { client.input.end(); await sleep(50); } else await cancel(client, FIRST_CALL);
    held.open();
    const record = await settled(world);
    assert.deepEqual([record.stage, record.error, record.question ?? null], [stage, undefined, null]);
    assert.equal(world.launched().length, 0);

    // the same session, as a restarted server finds it.
    const later = world.connect(session, { waitMs: 0 });
    assert.equal(await listedState(later), 'starting');
    const answer = await later.call('start_session', again);
    assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
    assert.equal(world.launched().length, 1);
  });

  test('during a question opens no pane, and a yes that comes late does not act', async t => {
    const world = await createWorld(t);
    let reply;
    const client = world.connect(world.addSession(), { waitMs: 0, answer: () => new Promise(resolve => { reply = resolve; }) });
    client.call('start_session', newRequest({ agent: named('claude'), workspace: { type: 'directory' } }));
    await world.until(() => reply, 'the question');
    await cancel(client, FIRST_CALL);
    const record = await settled(world);
    reply(YES);
    await sleep(100);
    assert.deepEqual([record.stage, record.approvals], ['recorded', {}]);
    assert.equal(world.launched().length, 0);
    assert.equal(await listedState(client), 'needs_human');
  });

  test('before a question asks none', async t => {
    // a worktree outside the usual folders is asked about only after the model was chosen.
    const { world, client } = await starting(t);
    const request = newRequest({ agent: named('claude'), workspace: { type: 'new_branch', branch: 'far', worktree_path: join(world.root, 'far') } });
    // the quota probe runs the program that mise keeps, not the one on PATH.
    const held = await gate(world, 'claude', 'auth', join(world.home, '.local', 'share', 'mise', 'shims'));
    client.call('start_session', request);
    await held.reached();
    await cancel(client, FIRST_CALL);
    held.open();
    await settled(world);
    assert.equal(client.questions.length, 0);
    assert.equal(world.launched().length, 0);
  });

  test('after the pane was opened keeps it and the launch, whatever it shows by then', async t => {
    const { world, client, start } = await starting(t);
    world.update(state => { state.behaviour.screens = { claude: LIMIT }; });
    const held = await gate(world, 'rex', 'run');
    start();
    await held.reached();
    await cancel(client, FIRST_CALL);
    held.open();
    const record = await settled(world);
    assert.deepEqual([record.stage, record.pane.block], ['launched', world.launched()[0].block_id]);
    // a later call finds it, and judges it as ever.
    const found = await client.call('start_session', again);
    assert.equal(found.status, 'failed', JSON.stringify(found));
    assert.match(found.reason, /reached a usage limit/);
  });
});

describe('a cancelled send_message', { concurrency: true, skip }, () => {
  // the parent of a family took `initialize` and `start_session` before this.
  const SEND = 3;
  const codexFamily = t => family(t, { host: 'codex', options: { readWaitMs: 20_000 } });

  test('while the recipient is proven sends no notice and stores nothing', async t => {
    const { world, parent, launchId } = await codexFamily(t);
    const held = await gate(world, 'rex', 'title');
    parent.call('send_message', note(launchId));
    await held.reached();
    await cancel(parent, SEND);
    held.open();
    await sleep(1000);
    assert.equal(world.read().queued, undefined);
    assert.deepEqual(world.messages(), []);
  });

  test('after the notice went out changes nothing', async t => {
    const { world, parent, childSession, launchId } = await codexFamily(t);
    parent.call('send_message', note(launchId));
    await world.until(() => world.read().queued?.length, 'the notice');
    world.close(childSession);
    await cancel(parent, SEND);
    await sleep(500);
    assert.equal(typeof world.messages()[0].text, 'string');
  });

  test('directly before the notice sends none, and takes a new message back but not a resent one', async t => {
    const world = await createWorld(t);
    const withdrawn = [];
    const queued = [];
    const context = {
      signal: AbortSignal.abort(), store: { root: world.stateRoot },
      // no earlier notice of the resent messages is known to have gone out.
      messages: { withdraw: async id => withdrawn.push(id) > 0, read: async () => null },
      tools: { find: async () => { queued.push('codex'); return join(world.stubs, 'codex'); }, env: {}, home: world.home },
    };
    for (const host of ['claude', 'codex']) {
      const target = { relation: 'parent', to: { host, conversation: 'conversation' } };
      const fresh = await deliver(context, `new-${host}`, target, 'conversation');
      const resent = await deliver(context, `resent-${host}`, target, 'conversation', { isResend: true });
      assert.deepEqual([fresh.status, resent.status], ['not_delivered', 'unknown']);
      for (const answer of [fresh, resent]) assert.match(answer.reason, /cancelled before the notice went out/);
    }
    assert.deepEqual(withdrawn, ['new-claude', 'new-codex']);
    assert.deepEqual(world.inbox('conversation'), []);
    assert.equal(world.read().queued, undefined);
  });
});

test('a question of a cancelled call is not sent, and a yes that comes after the cancellation is a no', { skip }, async () => {
  const output = new PassThrough();
  let sent = '';
  output.on('data', chunk => { sent += chunk; });
  const connection = createConnection({ input: new PassThrough(), output, tools: [], callTool: async () => ({}) });
  await assert.rejects(connection.request('elicitation/create', {}, { signal: AbortSignal.abort(), timeout: 100 }), /cancelled/);
  assert.equal(sent, '');

  const controller = new AbortController();
  const ask = createAsker({ clientCapabilities: { elicitation: {} }, request: async () => { controller.abort(); return YES; } }, { host: 'claude' });
  assert.equal(await ask({ title: 'Go on?', details: [], choices: ['no', 'yes'], safe: 'no', signal: controller.signal }), 'no');
});
