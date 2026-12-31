// use the same record and locks as the server, with a stand-in for the final effects.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Refusal } from '../../config/dot_agents/bin/rex-sessions/errors.mjs';
import { assertReleaseReady, claimStart, withReleaseGuard } from '../../config/dot_agents/bin/rex-sessions/release-guard.mjs';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { newRequest, skip } from './fixtures/harness.mjs';
import { NEXT, report } from './fixtures/messages.mjs';
import { LAUNCH, launch, readRecord } from './fixtures/release.mjs';
import { processTableOf } from './fixtures/world-table.mjs';

const request = newRequest({ request_key: 'next', workspace: { type: 'directory' } });

async function setup(t, options) {
  const made = await launch(t, options);
  const { world, childSession } = made;
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  const identity = { ...processTableOf(world.read), env: world.env, home: world.home, platform: process.platform };
  const caller = { ...childSession, conversations: [childSession.conversation] };
  const context = { store, identity, caller };
  const record = readRecord(world);
  const guard = (role, effect) => store.withLock(`drive:${LAUNCH}`, () => withReleaseGuard(context, record, role, effect));
  return { ...made, store, record, context, guard };
}

async function refusedBeforeEffect(made, role, reason) {
  const effect = () => assert.fail('the effect ran');
  await assert.rejects(made.guard(role, effect), error => error instanceof Refusal && reason.test(error.message));
  assert.equal(readRecord(made.world).release?.closing, undefined);
  assert.equal(made.hasFolder(), true);
}

test('a changed outcome invalidates a decision, even after the pane is gone', { skip }, async t => {
  const made = await setup(t);
  const child = made.connectChild();
  await child.call('send_message', report('merged'));
  Object.assign(made.record, readRecord(made.world));
  assert.equal(made.record.outcome, 'merged');
  await child.call('send_message', report('closed'));
  made.world.close(made.childSession);
  await made.store.update(LAUNCH, current => { current.pane = null; });
  await refusedBeforeEffect(made, 'parent', /final report meanwhile/);
  assert.equal(readRecord(made.world).outcome, 'closed');
});

test('a report cannot replace the decision during closure or after removal starts', { skip }, async t => {
  const made = await setup(t);
  const child = made.connectChild();
  const send = () => child.call('send_message', report('closed'));
  await made.guard('parent', async () => {
    assert.match((await send()).reason, /being released/);
    assert.equal(readRecord(made.world).outcome, null);
    await made.store.update(LAUNCH, current => { current.release.acted = true; });
  });
  assert.match((await send()).reason, /was released/);
  assert.equal(readRecord(made.world).outcome, null);
  assert.deepEqual(made.world.messages(), []);
});

test('a closing flag left by a dead server does not block the final report', { skip }, async t => {
  const made = await setup(t);
  await made.store.update(LAUNCH, current => { current.release = { closing: true }; });
  const child = made.connectChild();
  const message = report('merged');
  await child.call('send_message', message);
  const record = readRecord(made.world);
  assert.deepEqual([record.outcome, record.summary], ['merged', message.message.text]);
});

test('an acceptance while the starter is deciding stops the effect', { skip }, async t => {
  const made = await setup(t, { accepted: false });
  assert.equal((await made.connectChild().call('accept_assignment', { launch_id: LAUNCH })).launch_id, LAUNCH);
  await refusedBeforeEffect(made, 'starter', /assignment changed/);
});

test('an unreadable record or a parent that reopens blocks self-release', { skip }, async t => {
  const made = await setup(t);
  made.world.close(made.parentSession);
  await assertReleaseReady(made.context, made.record, 'self');
  made.world.addSession({ conversation: made.parentSession.conversation });
  await refusedBeforeEffect(made, 'self', /parent session is open/);
  const id = 'launch-0000000000000002';
  const file = join(made.world.stateRoot, 'records', `${id}.json`);
  for (const content of ['{', JSON.stringify({ version: 1, launch_id: id, parent: {} })]) {
    writeFileSync(file, content);
    await refusedBeforeEffect(made, 'self', /unreadable/);
  }
});

test('a child with an array in its parent conversation blocks release', { skip }, async t => {
  const made = await setup(t);
  const started = await made.connectChild().call('start_session', request);
  await made.store.update(started.launch_id, current => {
    current.parent.conversation = [current.parent.conversation];
  });
  await refusedBeforeEffect(made, 'parent', /unreadable/);
});

test('a start during the question blocks release even before it has a folder', { skip }, async t => {
  const made = await setup(t);
  await assertReleaseReady(made.context, made.record, 'parent');
  const started = await made.connectChild().call('start_session', request);
  assert.equal(started.status, 'needs_human', JSON.stringify(started));
  assert.equal((await made.store.read(started.launch_id)).place, null);
  await refusedBeforeEffect(made, 'parent', new RegExp(`release them first: ${started.launch_id}`));
});

test('registration and a live drive each block the effect', { skip }, async t => {
  const made = await setup(t);
  const id = 'launch-0000000000000002';
  const { unlock } = await claimStart(made.context, async () => {
    await refusedBeforeEffect(made, 'parent', /starting a launch/);
    await made.store.write({ ...made.record, launch_id: id, parent: made.record.child, child: null, pane: null, place: null, stage: 'failed' });
    return id;
  });
  try { await refusedBeforeEffect(made, 'parent', /release them first/); }
  finally { await unlock(); }
  assert.equal(await made.guard('parent', () => 'ready'), 'ready');
});

test('a release excludes new starts and continuations across a clear, even when the effect fails', { skip }, async t => {
  const made = await setup(t);
  const { world, store, record } = made;
  const id = 'launch-0000000000000002';
  await store.write({ ...record, launch_id: id, parent: record.child, child: null, pane: null, place: null, stage: 'failed' });
  const child = world.connect(world.become(made.childSession, NEXT, { isCleared: true }));
  const change = async () => {
    for (const args of [request, { request: { action: 'continue', launch_id: id } }]) {
      assert.match((await child.call('start_session', args)).reason, /session is being released/);
    }
    assert.equal((await store.list()).length, 2);
    throw new Refusal('the effect stopped');
  };
  await assert.rejects(made.guard('parent', change), /effect stopped/);
  assert.equal(readRecord(world).release.closing, undefined);
  assert.equal((await child.call('start_session', request)).status, 'needs_human');
});

test('two starts can both wait for the human without holding each other back', { skip }, async t => {
  const made = await setup(t);
  const pending = Promise.withResolvers();
  const options = { answer: () => pending.promise, questionTimeoutMs: 20_000 };
  const first = made.connectChild(options);
  const second = made.connectChild(options);
  const starts = Promise.all([
    first.call('start_session', request),
    second.call('start_session', newRequest({ request_key: 'other', workspace: { type: 'directory' } })),
  ]);
  try {
    await made.world.until(() => first.questions.length && second.questions.length, 'both start questions');
  } finally {
    pending.resolve({ action: 'decline' });
  }
  const answers = await starts;
  assert.deepEqual(answers.map(answer => answer.status), ['needs_human', 'needs_human']);
  assert.notEqual(answers[0].launch_id, answers[1].launch_id);
  assert.deepEqual([first.questions.length, second.questions.length], [1, 1]);
});

test('a release can forget the record under the guard', { skip }, async t => {
  const made = await setup(t);
  const { store, record } = made;
  await made.guard('parent', () => store.forget(record));
  assert.equal(await store.read(LAUNCH), null);
  assert.equal(await store.releasedSession(made.context.caller), LAUNCH);
});

test('a refused release retry preserves the closing flag from an interrupted release', { skip }, async t => {
  const made = await setup(t);
  await made.store.update(LAUNCH, current => { current.release = { closing: true }; });
  await made.connectChild().call('start_session', request);
  await assert.rejects(made.guard('parent', () => assert.fail('the effect ran')), /release them first/);
  assert.equal(readRecord(made.world).release.closing, true);
});
