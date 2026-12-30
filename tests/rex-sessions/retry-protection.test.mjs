import assert from 'node:assert/strict';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { again, continuing, createWorld, newRequest, runs, skip, YES } from './fixtures/harness.mjs';

const request = newRequest({ workspace: { type: 'directory' } });
const callerOf = ({ host, conversation }) => ({ host, conversations: [conversation] });

test('a forgotten launch keeps its request identity only for its parties', { skip }, async t => {
  const world = await createWorld(t);
  const starter = world.addSession();
  const parent = world.connect(starter, { waitMs: 20_000, answer: () => YES });
  const { answer, session } = await world.startAndAccept(parent, request);
  assert.equal(answer.status, 'started');
  const id = answer.launch_id;
  const [record] = await world.records();
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  await store.withLock(`drive:${id}`, () => store.forget(record));
  assert.equal(await store.read(id), null);
  assert.deepEqual(await world.records(), []);

  const released = join(world.stateRoot, 'released');
  const [name] = await readdir(released);
  const file = join(released, name);
  assert.equal((await stat(released)).mode & 0o777, 0o700);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const content = await readFile(file, 'utf8');
  for (const secret of [record.task, record.request_key, starter.conversation, session.conversation]) {
    assert.ok(!content.includes(secret) && !name.includes(secret));
  }

  const stranger = world.addSession({ conversation: '22222222-2222-4222-8222-222222222222' });
  const owner = callerOf(starter);
  const child = callerOf(session);
  assert.equal(await store.releasedSession(child), id);
  assert.equal(await store.releasedSession(owner), null);
  assert.equal(await store.releasedKey(owner, record.request_key), id);
  assert.equal(await store.releasedKey(child, record.request_key), null);
  for (const party of [owner, child]) assert.equal(await store.releasedLaunch(id, party), true);
  for (const unrelated of [callerOf(stranger), { ...child, host: owner.host }]) {
    assert.equal(await store.releasedSession(unrelated), null);
    assert.equal(await store.releasedLaunch(id, unrelated), false);
    assert.equal(await store.releasedKey(unrelated, record.request_key), null);
  }

  const retry = world.connect(starter);
  for (const args of [request, again, continuing(id)]) {
    const result = await retry.call('start_session', args);
    assert.equal(result.status, 'refused');
    assert.ok(result.reason.includes(id));
    assert.match(result.reason, /released/);
  }
  assert.equal(runs(world), 1);
  assert.deepEqual(await world.records(), []);

  const { parties } = JSON.parse(content);
  await writeFile(file, JSON.stringify({ parties }));
  for (const args of [request, again, continuing(id)]) {
    const result = await retry.call('start_session', args);
    assert.equal(result.status, 'refused');
    assert.match(result.reason, /unreadable/);
  }
  assert.equal(runs(world), 1);
  assert.deepEqual(await world.records(), []);
  await writeFile(file, content);

  const other = world.connect(stranger, { answer: () => YES });
  for (const args of [again, continuing(id)]) {
    const result = await other.call('start_session', args);
    assert.equal(result.status, 'refused');
    assert.match(result.reason, /started no launch/);
    assert.ok(!result.reason.includes(id));
  }
  const own = await other.call('start_session', request);
  assert.equal(own.status, 'unconfirmed');
  assert.notEqual(own.launch_id, id);
});

test('a closing or acted release guards assignment and stops a launch retry', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 0, answer: () => YES });
  const start = await parent.call('start_session', request);
  assert.equal(start.status, 'unconfirmed');
  const id = start.launch_id;
  const child = world.connect(world.sessionIn(start.pane.id));
  const accept = () => child.call('accept_assignment', { launch_id: id });
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  const expectRefusal = async result => {
    assert.equal(result.status, 'refused');
    assert.match(result.reason, /release/);
    assert.equal(result.task, undefined);
  };

  await store.withLock(`drive:${id}`, async () => {
    await store.update(id, record => { record.release = { closing: true }; });
    await expectRefusal(await accept());
    assert.equal((await store.read(id)).child, null);
    const busy = await parent.call('start_session', again);
    assert.equal(busy.status, 'unconfirmed');
    assert.match(busy.reason, /another call/);
  });
  await expectRefusal(await parent.call('start_session', continuing(id)));
  assert.equal((await accept()).launch_id, id);
  await store.update(id, record => { record.release = { acted: true }; });
  await expectRefusal(await accept());
  await expectRefusal(await parent.call('start_session', request));
  assert.equal(runs(world), 1);
});
