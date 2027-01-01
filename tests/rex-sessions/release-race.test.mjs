// calls that run into a release, and what is there once it is done.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { HEARTBEAT_MS } from '../../config/dot_agents/bin/rex-sessions/contract.mjs';
import { KEEP } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { choose, named, newRequest, createWorld, runs, skip } from './fixtures/harness.mjs';
import { ALL, answering, BY_CALLER, CHOSEN, everything, launch, LAUNCH, NO_PULL_REQUEST, release, sessionFile, UNKNOWN_PULL, why, writeRecord } from './fixtures/release.mjs';

async function whileAsking(made, meanwhile) {
  let finish;
  const open = new Promise(resolve => { finish = resolve; });
  const first = made.connectParent({ answer: async () => { await open; return choose(ALL); } });
  const pending = release(first);
  try {
    await made.world.until(() => first.questions.length, 'the question');
    await meanwhile();
  } finally {
    finish();
    await pending;
  }
  return pending;
}

test('a release in progress rejects a second release and a resume', { skip }, async t => {
  const made = await launch(t, { accepted: false });
  const answer = await whileAsking(made, async () => {
    const other = made.connectParent();
    assert.match((await release(other)).reason, /another call is working/);
    const resumed = await other.call('start_session', { request: { action: 'continue', launch_id: LAUNCH } });
    assert.match(resumed.reason, /another call is working/);
  });
  assert.equal(answer.status, 'released', JSON.stringify(answer));
});

test('a launch that is accepted while its release asks is not closed as one that nobody accepted', { skip }, async t => {
  const made = await launch(t, { accepted: false });
  const child = made.connectChild();
  const answer = await whileAsking(made, async () => {
    assert.equal((await child.call('accept_assignment', { launch_id: LAUNCH })).launch_id, LAUNCH);
  });
  assert.equal(answer.status, 'refused', JSON.stringify(answer));
  assert.match(answer.reason, /accepted this launch meanwhile/);
  assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
});

test('a report that arrives while the release asks goes into the result and stays the parent\'s', { skip }, async t => {
  const made = await launch(t);
  const child = made.connectChild();
  const parent = made.connectParent({ answer: answering('yes', async () => {
    await child.call('send_message', { message: { type: 'report', outcome: 'failed', text: 'It did not work.' } });
    return choose(KEEP);
  }) });
  writeFileSync(join(made.folder, 'work.txt'), 'x');
  const answer = await release(parent, { outcome: 'done' });
  assert.deepEqual(why(answer), ['kept', CHOSEN]);
  assert.deepEqual(answer.report, { outcome: 'failed', summary: 'It did not work.' });
  const listed = await made.connectParent().call('list_sessions', {});
  assert.equal(listed.children[0].summary, answer.report.summary);
  assert.equal(listed.children[0].unread, 1);
  assert.equal(listed.children[0].branch, made.branch);
  assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
});

test('a corrected summary supersedes the deletion answer even when the outcome is unchanged', { skip }, async t => {
  const made = await launch(t, { outcome: 'failed' });
  const child = made.connectChild();
  const answer = await whileAsking(made, async () => {
    await child.call('send_message', { message: { type: 'report', outcome: 'failed', text: 'Reproduced on retry.' } });
  });
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.deepEqual(answer.report, { outcome: 'failed', summary: 'Reproduced on retry.' });
  assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  const listed = await made.connectParent().call('list_sessions', {});
  assert.equal(listed.children[0].summary, answer.report.summary);
});

test('once a release has begun, the launch is neither accepted nor continued', { skip }, async t => {
  const made = await launch(t, { accepted: false });
  writeRecord(made.world, record => { record.release = { acted: true }; });
  assert.match((await made.connectChild().call('accept_assignment', { launch_id: LAUNCH })).reason, /being released/);
  const resumed = await made.connectParent().call('start_session', { request: { action: 'continue', launch_id: LAUNCH } });
  assert.match(resumed.reason, /a release of .* has begun/);
});

test('the released launch still lists the report and the retained branch', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  await release(made.connectParent());
  const listed = await made.connectParent().call('list_sessions', {});
  assert.equal(listed.children[0].state, 'released');
  assert.equal(listed.children[0].summary, 'Traced it.');
  assert.equal(listed.children[0].branch, made.branch);
});

/** @throws when the simulated session file contains invalid JSON. */
test('a released launch leaves no record and no text, and its request key starts nothing again', { skip }, async t => {
  let heartbeat;
  t.after(() => clearInterval(heartbeat));
  const world = await createWorld(t);
  const parentSession = world.addSession();
  // a slow launch and several releases can outlast a single presence mark.
  heartbeat = setInterval(() => world.mark(parentSession.conversation), HEARTBEAT_MS);
  const parent = world.connect(parentSession, { waitMs: 20_000 });
  const request = newRequest({ agent: named('claude') });
  const started = await world.startAndAccept(parent, request);
  const launchId = started.answer.launch_id;
  const file = sessionFile(world, started.session.hostPid);
  const session = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...session, status: 'idle' }));
  await started.child.call('send_message', { message: { type: 'report', outcome: 'done', text: 'Traced it.' } });
  assert.equal(world.messages().length, 1);

  const released = await release(parent, { target: launchId });
  // origin is a folder here, so the state comes from the human, who is not there.
  assert.deepEqual(why(released), ['needs_human', UNKNOWN_PULL]);
  const human = world.connect(parentSession, { answer: answering('no pull request') });
  const done = await release(human, { target: launchId });
  assert.deepEqual(why(done), ['kept', NO_PULL_REQUEST]);
  const approved = world.connect(parentSession, { answer: answering('no pull request', ALL) });
  const removed = await release(approved, { target: launchId, resources: 'remove_all' });
  assert.equal(removed.status, 'released', JSON.stringify(removed));
  assert.deepEqual(await world.records(), []);
  assert.deepEqual(world.messages(), []);
  assert.deepEqual(world.branches(), ['main']);

  const again = await parent.call('start_session', request);
  assert.match(again.reason, new RegExp(`${launchId}, which was released; a new start takes a new key`));
  for (const form of [{ request_key: request.request.request_key }, { launch_id: launchId }]) {
    assert.match((await parent.call('start_session', { request: { action: 'continue', ...form } })).reason, /was released/);
  }
  const repeated = await release(parent, { target: launchId });
  assert.equal(repeated.status, 'released', JSON.stringify(repeated));
  assert.equal(runs(world), 1);
  assert.equal(world.launched().length, 0);
});

test('a session releases itself from the folder that it removes, and its server goes on answering', { skip }, async t => {
  const made = await launch(t, { kind: 'independent' });
  const child = made.world.spawnServer(made.childSession, { cwd: made.folder });
  const released = await release(child, { target: 'self', outcome: 'done' });
  assert.deepEqual(why(released), ['kept', NO_PULL_REQUEST]);
  assert.deepEqual(everything(made), [true, false, true]);
  const listed = await child.call('list_sessions', {});
  assert.deepEqual(listed.children, [], JSON.stringify(listed));
  const again = await release(child, { target: 'self', outcome: 'done', resources: 'keep_all' });
  assert.deepEqual(why(again), ['kept', BY_CALLER]);
});
