// what the quota allows, and the direct question when it does not decide.
import assert from 'node:assert/strict';
import test from 'node:test';
import { choose, createWorld, named, newRequest, skip } from './fixtures/harness.mjs';

const start = overrides => newRequest({ agent: { mode: 'auto', complexity: 'high' }, ...overrides });
const again = { request: { action: 'continue', request_key: 'key-1' } };

test('an unknown quota asks the human, and only a named provider launches, once', { skip }, async t => {
  for (const [agent, offers] of [[undefined, ['do not start', 'claude', 'codex']], [named('claude'), ['do not start', 'claude']]]) {
    await t.test(agent ? 'for a named host' : 'for an automatic choice', async tt => {
      const world = await createWorld(tt, { quota: { claude: 'unknown', codex: 'unknown' } });
      world.update(state => { state.behaviour.screen = '  Usage limit reached'; });
      const client = world.connect(world.addSession(), { answer: () => choose('claude') });
      const answer = await client.call('start_session', start(agent && { agent }));
      const [question] = client.questions;
      assert.deepEqual(question.requestedSchema.properties.choice.enum, offers);
      assert.equal(question.requestedSchema.properties.choice.default, 'do not start');
      assert.match(question.message, /claude/);
      // the chosen provider is not replaced when it fails.
      assert.equal(answer.status, 'failed', JSON.stringify(answer));
      assert.equal(answer.attempts.length, 1);
      assert.equal(client.questions.length, 1);
    });
  }
});

test('any other answer creates nothing, and continuing asks again', { skip }, async t => {
  const world = await createWorld(t, { quota: { claude: 'unknown', codex: 'unknown' } });
  const caller = world.addSession();
  let reply = { action: 'decline' };
  const client = world.connect(caller, { answer: () => reply });
  const first = await client.call('start_session', start());
  assert.equal(first.status, 'needs_human');
  assert.ok(first.quota.length);
  for (reply of [{ action: 'cancel' }, choose('do not start'), choose('other'), { action: 'accept' }]) {
    assert.equal((await client.call('start_session', again)).status, 'needs_human');
  }
  assert.equal(client.questions.length, 5);
  const silent = world.connect(caller, { capabilities: {} });
  assert.equal((await silent.call('start_session', again)).status, 'needs_human');
  assert.equal(silent.questions.length, 0);
  assert.equal(world.launched().length, 0);
  assert.deepEqual(world.branches(), ['main']);

  reply = choose('codex');
  const answer = await client.call('start_session', again);
  assert.equal(answer.status, 'unconfirmed');
  assert.equal(answer.agent.host, 'codex');
  assert.equal(world.launched().length, 1);
});

test('a provider that cannot be used stays refused, also when named', { skip }, async t => {
  for (const state of ['exhausted', 'signed-out', 'api-key']) {
    await t.test(state, async tt => {
      const world = await createWorld(tt, { quota: { claude: state } });
      const client = world.connect(world.addSession(), { answer: () => choose('claude') });
      const answer = await client.call('start_session', start({ agent: named('claude') }));
      assert.equal(answer.status, 'failed', JSON.stringify(answer));
      assert.match(answer.reason, /quota rules/);
      assert.equal(client.questions.length, 0);
      assert.equal(world.launched().length, 0);
      // an automatic choice uses the other one.
      const automatic = await client.call('start_session', start({ request_key: 'key-2' }));
      assert.equal(automatic.agent.host, 'codex');
    });
  }
});
