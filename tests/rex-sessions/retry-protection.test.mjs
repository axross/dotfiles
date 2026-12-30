import assert from 'node:assert/strict';
import { readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createMessages, DAY_MS } from '../../config/dot_agents/bin/rex-sessions/messages.mjs';
import { predecessors, pruneMoves, successors } from '../../config/dot_agents/bin/rex-sessions/presence.mjs';
import { createStore, digest } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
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
  const name = `${digest(starter.host, starter.conversation, record.request_key)}.json`;
  const file = join(released, name);
  assert.equal((await stat(released)).mode & 0o777, 0o700);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const content = await readFile(file, 'utf8');
  for (const entry of await readdir(released)) {
    const data = await readFile(join(released, entry), 'utf8');
    for (const secret of [record.task, record.request_key, starter.conversation, session.conversation]) {
      assert.ok(!data.includes(secret) && !entry.includes(secret));
    }
  }

  const stranger = world.addSession({ conversation: '22222222-2222-4222-8222-222222222222' });
  const owner = callerOf(starter);
  const child = callerOf(session);
  assert.equal(await store.releasedSession(child), id);
  assert.equal(await store.releasedSession(owner), null);
  assert.equal(await store.releasedKey(owner, record.request_key), id);
  assert.equal(await store.releasedKey(child, record.request_key), null);
  for (const party of [owner, child]) assert.equal(await store.isReleasedLaunch(id, party), true);
  for (const unrelated of [callerOf(stranger), { ...child, host: owner.host }]) {
    assert.equal(await store.releasedSession(unrelated), null);
    assert.equal(await store.isReleasedLaunch(id, unrelated), false);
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
  const invalidParties = [[], [...parties, parties[0]], [parties[0], null], [parties[0], 'a'.repeat(63)], [parties[0], 'z'.repeat(64)]];
  for (const invalid of [{ parties }, ...invalidParties.map(parties => ({ launch_id: id, parties }))]) {
    await writeFile(file, JSON.stringify(invalid));
    for (const args of [request, again]) {
      const result = await retry.call('start_session', args);
      assert.equal(result.status, 'refused');
      assert.match(result.reason, /unreadable/);
    }
  }
  assert.equal(await store.releasedSession(child), id);
  assert.equal(await store.releasedSession(callerOf(stranger)), null);
  const unknown = 'launch-0000000000000000';
  assert.equal(await store.isReleasedLaunch(unknown, owner), false);
  assert.match((await retry.call('start_session', continuing(unknown))).reason, /started no launch/);
  assert.match((await retry.call('start_session', continuing(id))).reason, /released/);
  await writeFile(join(released, `${id}.json`), JSON.stringify({ parties }));
  assert.match((await retry.call('start_session', continuing(id))).reason, /unreadable/);
  assert.equal(runs(world), 1);
  assert.deepEqual(await world.records(), []);
  await writeFile(file, content);
  await writeFile(join(released, `${id}.json`), content);

  const other = world.connect(stranger, { answer: () => YES });
  for (const args of [again, continuing(id)]) {
    const result = await other.call('start_session', args);
    assert.equal(result.status, 'refused');
    assert.match(result.reason, /started no launch/);
    assert.ok(!result.reason.includes(id));
  }
  const misplaced = join(released, `${digest(stranger.host, stranger.conversation, record.request_key)}.json`);
  await writeFile(misplaced, content);
  for (const args of [request, again]) {
    const result = await other.call('start_session', args);
    assert.equal(result.status, 'refused');
    assert.match(result.reason, /unreadable/);
    assert.ok(!result.reason.includes(id));
  }
  await rm(misplaced);
  const own = await other.call('start_session', request);
  assert.equal(own.status, 'unconfirmed');
  assert.notEqual(own.launch_id, id);
});

test('an eight-day sweep preserves released parties through 101 clears and a cycle', { skip }, async t => {
  const world = await createWorld(t);
  const starter = world.addSession();
  const parent = world.connect(starter, { waitMs: 20_000, answer: () => YES });
  const { session, answer } = await world.startAndAccept(parent, newRequest({
    workspace: { type: 'directory' }, agent: { mode: 'auto', complexity: 'high' },
  }));
  assert.equal(answer.status, 'started');
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  await store.forget(await store.read(answer.launch_id));
  const clear = async (previous, number) => {
    const next = world.become(previous, `${String(number).padStart(8, '0')}-1111-4111-8111-111111111111`, { isCleared: true });
    const old = new Date(Date.now() - 8 * DAY_MS);
    await utimes(join(world.stateRoot, 'moves', `${next.conversation}.json`), old, old);
    return next;
  };
  let current = starter;
  for (let number = 1; number <= 101; number++) current = await clear(current, number);
  const child = await clear(session, 102);
  const unrelated = await clear(world.addSession({ conversation: '55555555-1111-4111-8111-111111111111' }), 103);
  // a broken unrelated key must not block a sweep or the caller's own lookups.
  await writeFile(join(world.stateRoot, 'released', `${digest('unrelated')}.json`), '{');
  await createMessages({ store }).sweep();
  assert.ok(!(await readdir(join(world.stateRoot, 'moves'))).includes(`${unrelated.conversation}.json`));
  const previous = await predecessors(world.stateRoot, child.conversation);
  assert.deepEqual(previous, [session.conversation]);
  assert.equal(await store.releasedSession({ host: child.host, conversations: [child.conversation, ...previous] }), answer.launch_id);
  const retry = world.connect(current);
  for (const args of [request, again, continuing(answer.launch_id)]) {
    const result = await retry.call('start_session', args);
    assert.equal(result.status, 'refused');
    assert.ok(result.reason.includes(answer.launch_id));
  }
  assert.equal(runs(world), 1);
  assert.deepEqual(await world.records(), []);

  const chain = await predecessors(world.stateRoot, current.conversation);
  assert.equal(chain.length, 101);
  assert.equal(chain.at(-1), starter.conversation);
  await writeFile(join(world.stateRoot, 'moves', `${starter.conversation}.json`),
    JSON.stringify({ from: current.conversation, to: starter.conversation }));
  assert.deepEqual(await predecessors(world.stateRoot, current.conversation), chain);
  const next = await successors(world.stateRoot, starter.conversation);
  assert.deepEqual(new Set(next), new Set([current.conversation, ...chain.slice(0, -1)]));
  assert.equal(next.length, 101);

  // a second move from one source still needs only one marker check.
  await clear(starter, 104);
  const checked = new Set();
  await pruneMoves(world.stateRoot, [], async from => {
    assert.ok(!checked.has(from));
    checked.add(from);
    return store.hasReleasedMove(from);
  }, 7 * DAY_MS);
  assert.ok(checked.has(starter.conversation));
  assert.deepEqual(await predecessors(world.stateRoot, current.conversation), chain);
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
