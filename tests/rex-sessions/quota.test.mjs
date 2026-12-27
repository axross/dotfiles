// what the quota allows, and the direct question when it does not decide.
import assert from 'node:assert/strict';
import test from 'node:test';
import { choose, createWorld, named, newRequest, skip } from './fixtures/harness.mjs';
import { ROWS, rowsOf } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { form } from './fixtures/messages.mjs';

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
      const { title, details } = form(question.message);
      assert.equal(title, 'Which provider should start this session?');
      assert.match(details, /claude/);
      assert.ok(rowsOf(details) <= ROWS, details);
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

test('an effort that a Codex model does not take is refused before anything is created', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.codexModels = [{ model: 'gpt-6.2-sol', supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }] }]; });
  const client = world.connect(world.addSession());
  const agent = effort => ({ ...named('codex'), effort });
  const refused = await client.call('start_session', start({ agent: agent('ultra') }));
  assert.equal(refused.status, 'failed', JSON.stringify(refused));
  assert.match(refused.reason, /does not support the effort ultra; it takes low, high/);
  assert.equal(world.launched().length, 0);
  assert.deepEqual(world.branches(), ['main']);
  // a supported effort, a model the list does not name, and no list at all are left to the start check.
  for (const [key, change] of [['key-2', () => {}], ['key-3', state => { state.codexModels = []; }], ['key-4', state => { delete state.codexModels; }]]) {
    world.update(change);
    const answer = await client.call('start_session', start({
      request_key: key, agent: agent(key === 'key-2' ? 'high' : 'ultra'), workspace: { type: 'new_branch', branch: key },
    }));
    assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
  }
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
